import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { AlertLogRecord, BudgetConfigData, ExpenseRecord } from "@/lib/finance/types";
import type { AuthUser } from "@/lib/auth/session";
import type { WishlistItemRecord } from "@/lib/wishlist/types";

export type OfflineSyncOp =
  | {
      opId: string;
      type: "CREATE";
      clientId: string;
      createdAtMs: number;
      payload: {
        amount: number;
        category: ExpenseRecord["category"];
        description: string;
        paymentMethod: ExpenseRecord["paymentMethod"];
        occurredAt: string;
        clientId: string;
      };
    }
  | {
      opId: string;
      type: "UPDATE";
      expenseId: string;
      createdAtMs: number;
      payload: Partial<Pick<ExpenseRecord, "amount" | "category" | "description" | "paymentMethod" | "occurredAt">>;
    }
  | {
      opId: string;
      type: "DELETE";
      expenseId: string;
      createdAtMs: number;
    };

export interface OfflineSnapshot {
  key: "snapshot";
  user: AuthUser;
  config: BudgetConfigData;
  wishlist: WishlistItemRecord[];
  alerts: AlertLogRecord[];
  lastSyncAt: string;
}

interface SmartSpendOfflineSchema extends DBSchema {
  expenses: {
    key: string;
    value: ExpenseRecord;
  };
  syncQueue: {
    key: string;
    value: OfflineSyncOp;
  };
  meta: {
    key: string;
    value: OfflineSnapshot | { key: string; value: unknown };
  };
}

const DB_NAME = "smartspend-offline-v1";
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<SmartSpendOfflineSchema>> | null = null;

function getDb() {
  if (typeof window === "undefined") {
    throw new Error("IndexedDB is only available in browser");
  }
  if (!dbPromise) {
    dbPromise = openDB<SmartSpendOfflineSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains("expenses")) {
          db.createObjectStore("expenses", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("syncQueue")) {
          db.createObjectStore("syncQueue", { keyPath: "opId" });
        }
        if (!db.objectStoreNames.contains("meta")) {
          db.createObjectStore("meta", { keyPath: "key" });
        }
      },
    });
  }
  return dbPromise;
}

export async function saveOfflineBootstrap(data: {
  user: AuthUser;
  config: BudgetConfigData;
  expenses: ExpenseRecord[];
  wishlist: WishlistItemRecord[];
  alerts: AlertLogRecord[];
}): Promise<void> {
  const db = await getDb();
  const pendingOps = await db.getAll("syncQueue");

  // Preserve locally queued un-synced changes when saving server snapshot
  const pendingCreateClientIds = new Set(
    pendingOps.filter((o) => o.type === "CREATE").map((o) => o.clientId)
  );
  const existingLocal = await db.getAll("expenses");
  const unsyncedCreates = existingLocal.filter(
    (e) => e.pendingSync && e.clientId && pendingCreateClientIds.has(e.clientId)
  );

  const tx = db.transaction(["expenses", "meta"], "readwrite");
  const expStore = tx.objectStore("expenses");
  await expStore.clear();

  const seenClientIds = new Set<string>();
  for (const exp of data.expenses) {
    if (exp.clientId) seenClientIds.add(exp.clientId);
    await expStore.put({ ...exp, pendingSync: false });
  }
  for (const localExp of unsyncedCreates) {
    if (!localExp.clientId || !seenClientIds.has(localExp.clientId)) {
      await expStore.put(localExp);
    }
  }

  await tx.objectStore("meta").put({
    key: "snapshot",
    user: data.user,
    config: data.config,
    wishlist: data.wishlist,
    alerts: data.alerts,
    lastSyncAt: new Date().toISOString(),
  });
  await tx.done;
}

export async function loadOfflineBootstrap(): Promise<{
  snapshot: OfflineSnapshot | null;
  expenses: ExpenseRecord[];
  pendingOps: OfflineSyncOp[];
}> {
  const db = await getDb();
  const [metaEntry, expensesList, pendingOps] = await Promise.all([
    db.get("meta", "snapshot"),
    db.getAll("expenses"),
    db.getAll("syncQueue"),
  ]);

  const snapshot = metaEntry && "user" in metaEntry ? metaEntry : null;
  expensesList.sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime());
  pendingOps.sort((a, b) => a.createdAtMs - b.createdAtMs);

  return {
    snapshot,
    expenses: expensesList.filter((e) => !e.deletedAt),
    pendingOps,
  };
}

export async function queueOfflineExpenseCreate(expense: ExpenseRecord): Promise<OfflineSyncOp> {
  const db = await getDb();
  const clientId = expense.clientId || expense.id;
  const op: OfflineSyncOp = {
    opId: `op-create-${clientId}`,
    type: "CREATE",
    clientId,
    createdAtMs: Date.now(),
    payload: {
      amount: expense.amount,
      category: expense.category,
      description: expense.description,
      paymentMethod: expense.paymentMethod,
      occurredAt: expense.occurredAt,
      clientId,
    },
  };
  const tx = db.transaction(["expenses", "syncQueue"], "readwrite");
  await tx.objectStore("expenses").put({ ...expense, clientId, pendingSync: true });
  await tx.objectStore("syncQueue").put(op);
  await tx.done;
  return op;
}

export async function queueOfflineExpenseUpdate(
  expense: ExpenseRecord,
  updates: Partial<Pick<ExpenseRecord, "amount" | "category" | "description" | "paymentMethod" | "occurredAt">>
): Promise<OfflineSyncOp> {
  const db = await getDb();
  const op: OfflineSyncOp = {
    opId: `op-update-${expense.id}-${Date.now()}`,
    type: "UPDATE",
    expenseId: expense.clientId || expense.id,
    createdAtMs: Date.now(),
    payload: updates,
  };
  const tx = db.transaction(["expenses", "syncQueue"], "readwrite");
  await tx.objectStore("expenses").put({
    ...expense,
    ...updates,
    updatedAt: new Date().toISOString(),
    pendingSync: true,
  });
  await tx.objectStore("syncQueue").put(op);
  await tx.done;
  return op;
}

export async function queueOfflineExpenseDelete(expense: ExpenseRecord): Promise<OfflineSyncOp> {
  const db = await getDb();
  const op: OfflineSyncOp = {
    opId: `op-delete-${expense.id}-${Date.now()}`,
    type: "DELETE",
    expenseId: expense.clientId || expense.id,
    createdAtMs: Date.now(),
  };
  const tx = db.transaction(["expenses", "syncQueue"], "readwrite");
  await tx.objectStore("expenses").delete(expense.id);
  await tx.objectStore("syncQueue").put(op);
  await tx.done;
  return op;
}

export async function getPendingSyncOps(): Promise<OfflineSyncOp[]> {
  const db = await getDb();
  const ops = await db.getAll("syncQueue");
  return ops.sort((a, b) => a.createdAtMs - b.createdAtMs);
}

export async function clearAcknowledgedOps(opIds: string[]): Promise<void> {
  if (!opIds.length) return;
  const db = await getDb();
  const tx = db.transaction("syncQueue", "readwrite");
  for (const id of opIds) {
    await tx.objectStore("syncQueue").delete(id);
  }
  await tx.done;
}

export async function clearAllOfflineData(): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(["expenses", "syncQueue", "meta"], "readwrite");
  await tx.objectStore("expenses").clear();
  await tx.objectStore("syncQueue").clear();
  await tx.objectStore("meta").clear();
  await tx.done;
}
