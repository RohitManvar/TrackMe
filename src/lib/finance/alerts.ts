import { formatINR, roundINR, toPaise } from "./format";
import type { BudgetConfigData, DailyProgressMetrics, TriggeredAlertCandidate } from "./types";

function resolveRuleThreshold(limit: number, mode: "percentage" | "amount", value: number): number {
  if (mode === "amount") return roundINR(Math.max(0, value));
  return roundINR((limit * value) / 100);
}

function buildDailyMessage(
  spent: number,
  limit: number,
  threshold: number,
  pct: number,
  label: string
): { title: string; message: string; severity: "info" | "warning" | "danger" } {
  if (spent > limit) {
    const exceeded = roundINR(spent - limit);
    return {
      title: "Daily Budget Exceeded",
      message: `Budget exceeded by ${formatINR(exceeded)}. Your total spending today is ${formatINR(spent)}.`,
      severity: "danger",
    };
  }
  if (pct >= 100 || spent === limit) {
    return {
      title: "Daily Budget Reached",
      message: `Warning! You have reached your ${formatINR(limit)} daily budget.`,
      severity: "danger",
    };
  }
  const remaining = Math.max(0, roundINR(limit - spent));
  if (pct >= 90) {
    return {
      title: label || "Almost at daily limit",
      message: `Almost at limit! You have spent ${formatINR(spent)} today. Only ${formatINR(remaining)} remaining.`,
      severity: "warning",
    };
  }
  if (pct >= 75) {
    return {
      title: label || "75% daily budget used",
      message: `You have spent ${formatINR(spent)} today. Only ${formatINR(remaining)} remaining.`,
      severity: "warning",
    };
  }
  return {
    title: label || `Daily threshold ${formatINR(threshold)} reached`,
    message: `You have spent ${formatINR(spent)} today. ${formatINR(remaining)} remaining of ${formatINR(limit)}.`,
    severity: "info",
  };
}

export function evaluateSpendingAlerts(
  metrics: DailyProgressMetrics,
  config: BudgetConfigData,
  existingTriggeredKeys: Set<string>
): {
  newAlerts: TriggeredAlertCandidate[];
  liveBanner: TriggeredAlertCandidate | null;
} {
  const candidates: TriggeredAlertCandidate[] = [];

  const scopes: Array<{
    scope: "daily" | "weekly" | "monthly";
    spent: number;
    limit: number;
    periodKey: string;
  }> = [
    {
      scope: "daily",
      spent: metrics.todaySpent,
      limit: metrics.effectiveDailyLimit,
      periodKey: metrics.dateKey,
    },
    {
      scope: "weekly",
      spent: metrics.weekSpent,
      limit: metrics.weeklyLimit,
      periodKey: metrics.weekKey,
    },
    {
      scope: "monthly",
      spent: metrics.monthSpent,
      limit: metrics.monthlyLimit,
      periodKey: metrics.monthKey,
    },
  ];

  for (const s of scopes) {
    if (s.limit <= 0 && s.spent <= 0) continue;
    const spentPaise = toPaise(s.spent);
    const limitPaise = toPaise(s.limit);
    const pct = s.limit > 0 ? (s.spent / s.limit) * 100 : 100;

    // 1. Check exceeded state
    if (limitPaise > 0 && spentPaise > limitPaise) {
      const ruleKey = `${s.scope}:exceeded`;
      const dedupKey = `${ruleKey}::${s.periodKey}`;
      const exceededBy = roundINR(s.spent - s.limit);
      const msg =
        s.scope === "daily"
          ? `Budget exceeded by ${formatINR(exceededBy)}. Your total spending today is ${formatINR(s.spent)}.`
          : `${s.scope === "weekly" ? "Weekly" : "Monthly"} budget exceeded by ${formatINR(exceededBy)}. Total spent: ${formatINR(s.spent)}.`;

      candidates.push({
        ruleKey,
        periodKey: s.periodKey,
        scope: s.scope,
        severity: "danger",
        title: `${s.scope === "daily" ? "Daily" : s.scope === "weekly" ? "Weekly" : "Monthly"} Budget Exceeded`,
        message: msg,
        thresholdAmount: s.limit,
        spentAmount: s.spent,
        shouldNotify: !existingTriggeredKeys.has(dedupKey),
      });
    }

    // 2. Check configured rules for this scope
    const matchingRules = (config.alertRules || [])
      .filter((r) => r.enabled && r.scope === s.scope)
      .map((r) => ({
        rule: r,
        threshold: resolveRuleThreshold(s.limit, r.mode, r.value),
      }))
      .filter(({ threshold }) => threshold > 0 && spentPaise >= toPaise(threshold))
      .sort((a, b) => b.threshold - a.threshold);

    for (let i = 0; i < matchingRules.length; i++) {
      const { rule, threshold } = matchingRules[i];
      const ruleKey = `${s.scope}:rule:${rule.id}`;
      const dedupKey = `${ruleKey}::${s.periodKey}`;
      const alreadyCrossedExceeded = limitPaise > 0 && spentPaise > limitPaise;
      // Only emit the highest newly triggered notification in this scope to avoid alert spam
      const isHighest = i === 0 && !alreadyCrossedExceeded;
      const rulePct = s.limit > 0 ? (threshold / s.limit) * 100 : 100;

      let title = rule.label;
      let message = "";
      let severity: "info" | "warning" | "danger" = rulePct >= 100 ? "danger" : rulePct >= 75 ? "warning" : "info";

      if (s.scope === "daily") {
        const built = buildDailyMessage(s.spent, s.limit, threshold, Math.max(pct, rulePct), rule.label);
        title = built.title;
        message = built.message;
        severity = built.severity;
      } else {
        const scopeName = s.scope === "weekly" ? "weekly" : "monthly";
        const remaining = Math.max(0, roundINR(s.limit - s.spent));
        message =
          s.spent >= s.limit
            ? `Warning! You have reached your ${formatINR(s.limit)} ${scopeName} budget.`
            : `${rule.label}: ${formatINR(s.spent)} spent out of ${formatINR(s.limit)} (${formatINR(remaining)} left).`;
      }

      candidates.push({
        ruleKey,
        periodKey: s.periodKey,
        scope: s.scope,
        severity,
        title,
        message,
        thresholdAmount: threshold,
        spentAmount: s.spent,
        shouldNotify: !existingTriggeredKeys.has(dedupKey) && isHighest,
      });
    }
  }

  // 3. Check Category-Specific Monthly Budgets
  for (const [category, catLimitRaw] of Object.entries(config.categoryBudgets || {})) {
    const catLimit = Number(catLimitRaw || 0);
    if (!Number.isFinite(catLimit) || catLimit <= 0) continue;
    const catSpent = metrics.categoryTotalsThisMonth[category] || 0;
    const catSpentPaise = toPaise(catSpent);
    const catLimitPaise = toPaise(catLimit);

    if (catSpentPaise > catLimitPaise) {
      const ruleKey = `category:${category}:exceeded`;
      const dedupKey = `${ruleKey}::${metrics.monthKey}`;
      const over = roundINR(catSpent - catLimit);
      candidates.push({
        ruleKey,
        periodKey: metrics.monthKey,
        scope: "category",
        severity: "danger",
        title: `${category} Budget Exceeded`,
        message: `${category} spending (${formatINR(catSpent)}) exceeded its ${formatINR(catLimit)} limit by ${formatINR(over)}.`,
        thresholdAmount: catLimit,
        spentAmount: catSpent,
        shouldNotify: !existingTriggeredKeys.has(dedupKey),
      });
    } else if (catSpentPaise >= Math.round(catLimitPaise * 0.8)) {
      const pctReached = catSpentPaise >= catLimitPaise ? 100 : 80;
      const ruleKey = `category:${category}:${pctReached}`;
      const dedupKey = `${ruleKey}::${metrics.monthKey}`;
      candidates.push({
        ruleKey,
        periodKey: metrics.monthKey,
        scope: "category",
        severity: pctReached >= 100 ? "danger" : "warning",
        title: `${category} Budget ${pctReached}% Reached`,
        message: `You have spent ${formatINR(catSpent)} on ${category} out of ${formatINR(catLimit)} this month.`,
        thresholdAmount: roundINR((catLimit * pctReached) / 100),
        spentAmount: catSpent,
        shouldNotify: !existingTriggeredKeys.has(dedupKey),
      });
    }
  }

  // Pick live dashboard banner: highest severity/priority daily alert, else weekly/monthly exceeded
  const dailyCandidates = candidates.filter((c) => c.scope === "daily");
  const liveBanner =
    dailyCandidates.find((c) => c.ruleKey === "daily:exceeded") ||
    dailyCandidates[0] ||
    candidates.find((c) => c.severity === "danger") ||
    candidates[0] ||
    null;

  // All crossed rules get logged to prevent duplicate future alerts; caller notifies those with shouldNotify=true
  // Also mark lower threshold rules that aren't already logged so they don't trigger later out-of-order
  const newAlerts = candidates.filter((c) => !existingTriggeredKeys.has(`${c.ruleKey}::${c.periodKey}`));

  return { newAlerts, liveBanner };
}
