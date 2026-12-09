import { expect, test } from "@playwright/test";

test.describe("SmartSpend End-to-End Application Flow", () => {
  test("full user journey: auth, quick entry, alerts, edit/delete, wishlist, analytics, offline sync, and isolation", async ({
    page,
    context,
    request,
  }) => {
    const uniqueSuffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const userAEmail = `tracker-${uniqueSuffix}@example.com`;
    const userBEmail = `isolated-${uniqueSuffix}@example.com`;

    // 1. Verify API enforces authentication
    const unauthRes = await request.get("/api/expenses");
    expect(unauthRes.status()).toBe(401);

    // 2. Verify PWA Manifest & Service Worker registration
    const manifestRes = await request.get("/manifest.webmanifest");
    expect(manifestRes.status()).toBe(200);
    const manifestJson = await manifestRes.json();
    expect(manifestJson.short_name).toBe("SmartSpend");
    expect(manifestJson.display).toBe("standalone");

    const swRes = await request.get("/sw.js");
    expect(swRes.status()).toBe(200);

    // 3. Register User A
    await page.goto("/");
    await page.getByLabel("Your Name").fill("Rohan");
    await page.getByLabel("Email Address").fill(userAEmail);
    await page.getByLabel("Password").fill("SmartSpend2026!");
    await page.getByRole("button", { name: /Start Tracking/i }).click();

    await expect(page.getByTestId("daily-budget-value")).toHaveText("₹200");
    await expect(page.getByTestId("spent-today-value")).toHaveText("₹0");
    await expect(page.getByTestId("remaining-budget-value")).toHaveText("₹200");
    await expect(page.getByTestId("daily-utilization-pct")).toHaveText("0%");

    // Verify Service Worker becomes active
    const swActive = await page.evaluate(async () => {
      if (!("serviceWorker" in navigator)) return false;
      const reg = await navigator.serviceWorker.ready;
      return Boolean(reg.active || reg.installing || reg.waiting);
    });
    expect(swActive).toBe(true);

    // Check zero horizontal overflow on viewport
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    expect(overflow).toBe(false);

    // 4. Quick Expense Entry: ₹150 -> triggers 75% alert
    await page.getByTestId("fab-add-expense").click();
    await page.getByRole("button", { name: "₹150", exact: true }).click();
    await page.getByLabel("Note (Optional)").fill("Lunch thali");
    await page.getByRole("button", { name: "Save Expense" }).click();

    await expect(page.getByTestId("spent-today-value")).toHaveText("₹150");
    await expect(page.getByTestId("remaining-budget-value")).toHaveText("₹50");
    await expect(page.getByTestId("daily-utilization-pct")).toHaveText("75%");
    await expect(page.getByTestId("dashboard-alert-banner")).toContainText("You have spent ₹150 today. Only ₹50 remaining.");

    // 5. Add ₹50 -> reaches ₹200 (100%)
    await page.getByTestId("fab-add-expense").click();
    await page.getByRole("button", { name: "₹50", exact: true }).click();
    await page.getByLabel("Note (Optional)").fill("Evening chai");
    await page.getByRole("button", { name: "Save Expense" }).click();

    await expect(page.getByTestId("spent-today-value")).toHaveText("₹200");
    await expect(page.getByTestId("daily-utilization-pct")).toHaveText("100%");
    await expect(page.getByTestId("dashboard-alert-banner")).toContainText("Warning! You have reached your ₹200 daily budget.");

    // 6. Exceed budget by ₹45 -> ₹245
    await page.getByTestId("fab-add-expense").click();
    await page.getByLabel("Amount (₹) *").fill("45");
    await page.getByRole("button", { name: "Snacks", exact: true }).click();
    await page.getByLabel("Note (Optional)").fill("Samosa");
    await page.getByRole("button", { name: "Save Expense" }).click();

    await expect(page.getByTestId("spent-today-value")).toHaveText("₹245");
    await expect(page.getByTestId("remaining-budget-value")).toHaveText("₹45");
    await expect(page.getByTestId("dashboard-alert-banner")).toContainText("Budget exceeded by ₹45. Your total spending today is ₹245.");

    // Reload to verify real PostgreSQL persistence
    await page.reload();
    await expect(page.getByTestId("spent-today-value")).toHaveText("₹245");

    // 7. History: filter, search, edit, delete
    await page.getByRole("link", { name: "History" }).first().click();
    await expect(page).toHaveURL(/\/history/);
    await expect(page.getByTestId("history-filtered-total")).toHaveText("₹245");

    await page.getByLabel("Search transactions").fill("Samosa");
    await expect(page.getByTestId("history-filtered-total")).toHaveText("₹45");

    // Edit Samosa 45 -> 20
    await page.getByRole("button", { name: /Edit Samosa/i }).click();
    await page.getByLabel("Amount (₹) *").fill("20");
    await page.getByRole("button", { name: "Save Changes" }).click();
    await expect(page.getByTestId("history-filtered-total")).toHaveText("₹20");

    // Delete Samosa (2-step confirm)
    await page.getByRole("button", { name: /Delete Samosa/i }).click();
    await page.getByRole("button", { name: /Delete Samosa/i }).click();
    await page.getByLabel("Clear search").click();
    await expect(page.getByTestId("history-filtered-total")).toHaveText("₹200");

    // 8. Wishlist & Future Purchase Planner
    await page.getByRole("link", { name: "Wishlist" }).first().click();
    await expect(page).toHaveURL(/\/wishlist/);
    await page.getByTestId("add-wishlist-btn").click();
    await page.getByLabel("Item Name *").fill("Running Shoes");
    await page.getByLabel("Estimated Price (₹) *").fill("3500");
    await page.getByLabel("Saved So Far (₹)").fill("1000");
    await page.getByLabel("Planned ₹/day").fill("50");
    await page.getByLabel("Reminder Schedule").selectOption("7d");
    await page.getByRole("button", { name: "Save to Wishlist" }).click();

    await expect(page.getByTestId("wishlist-total-value")).toHaveText("₹3,500");
    await expect(page.getByTestId("wishlist-total-saved")).toHaveText("₹1,000");
    await expect(page.getByText("Est. 50 days at ₹50/day")).toBeVisible();

    // Confirm wishlist item was NOT counted in expenses before purchase
    await page.getByRole("link", { name: "Home" }).first().click();
    await expect(page.getByTestId("spent-today-value")).toHaveText("₹200");

    // Add +₹500 savings & then Mark Purchased for ₹3,200
    await page.getByRole("link", { name: "Wishlist" }).first().click();
    await page.getByRole("button", { name: "+₹500" }).click();
    await expect(page.getByTestId("wishlist-total-saved")).toHaveText("₹1,500");
    await expect(page.getByText("Est. 40 days at ₹50/day")).toBeVisible();

    await page.getByRole("button", { name: "Mark Purchased" }).click();
    const purchaseDialog = page.getByRole("dialog", { name: "Complete Purchase" });
    await purchaseDialog.getByLabel("Actual Purchase Amount (₹) *").fill("3200");
    await purchaseDialog.getByLabel("Payment Method", { exact: true }).selectOption("Card");
    await purchaseDialog.getByRole("button", { name: "Confirm Purchase & Log Expense" }).click();
    await expect(page.getByText("Purchased for ₹3,200 & recorded in Expense History.")).toBeVisible();

    // Verify dashboard now reflects ₹200 + ₹3,200 = ₹3,400
    await page.getByRole("link", { name: "Home" }).first().click();
    await expect(page.getByTestId("spent-today-value")).toHaveText("₹3,400");

    // 9. Analytics & CSV Export
    await page.getByRole("link", { name: "Analytics" }).first().click();
    await expect(page).toHaveURL(/\/analytics/);
    await expect(page.getByRole("img", { name: "Daily Spending vs Daily Limit" })).toBeVisible();

    const csvRes = await page.request.get("/api/export/csv");
    expect(csvRes.status()).toBe(200);
    const csvText = await csvRes.text();
    expect(csvText).toContain("3200.00");
    expect(csvText).toContain("Wishlist purchase: Running Shoes");

    // 10. Settings: edit Daily Budget to ₹500 & check JSON backup
    await page.getByRole("link", { name: "Settings" }).first().click();
    await expect(page).toHaveURL(/\/settings/);
    await page.getByLabel("Daily Budget (₹)").fill("500");
    await page.getByTestId("save-settings-btn").click();
    await expect(page.getByText("Settings Saved")).toBeVisible();

    const backupRes = await page.request.get("/api/backup");
    expect(backupRes.status()).toBe(200);
    const backupJson = await backupRes.json();
    expect(backupJson.budgetConfig.dailyLimit).toBe(500);

    await page.getByRole("link", { name: "Home" }).first().click();
    await expect(page.getByTestId("daily-budget-value")).toHaveText("₹500");

    // 11. Offline Mode & Automatic Sync
    await context.setOffline(true);
    await page.getByTestId("fab-add-expense").click();
    await page.getByRole("button", { name: "₹10", exact: true }).click();
    await page.getByLabel("Note (Optional)").fill("Offline mint");
    await page.getByRole("button", { name: "Save Expense" }).click();

    await expect(page.getByTestId("spent-today-value")).toHaveText("₹3,410");
    await expect(page.getByText("Queued", { exact: true })).toBeVisible();

    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect(page.getByText("Offline Expenses Synced")).toBeVisible();
    await page.reload();
    await expect(page.getByTestId("spent-today-value")).toHaveText("₹3,410");

    // 12. Sign Out & Verify User Isolation
    await page.getByRole("link", { name: "Settings" }).first().click();
    await page.getByRole("button", { name: "Sign Out" }).click();
    await page.getByLabel("Your Name").fill("Priya");
    await page.getByLabel("Email Address").fill(userBEmail);
    await page.getByLabel("Password").fill("OtherUser2026!");
    await page.getByRole("button", { name: /Start Tracking/i }).click();

    await expect(page.getByTestId("daily-budget-value")).toHaveText("₹200");
    await expect(page.getByTestId("spent-today-value")).toHaveText("₹0");
  });
});
