"use client";

import React from "react";
import {
  CircleDot,
  Coffee,
  Cookie,
  Film,
  Fuel,
  HeartPulse,
  Home,
  Moon,
  Shirt,
  ShoppingBag,
  ShoppingBasket,
  Smartphone,
  Sun,
  Train,
  Utensils,
} from "lucide-react";
import { CATEGORY_META, type ExpenseCategory } from "@/lib/finance/constants";

const ICONS: Record<ExpenseCategory, React.ComponentType<{ className?: string }>> = {
  Food: Utensils,
  Breakfast: Coffee,
  Lunch: Sun,
  Dinner: Moon,
  Snacks: Cookie,
  Groceries: ShoppingBasket,
  Rent: Home,
  Petrol: Fuel,
  Recharge: Smartphone,
  Shopping: ShoppingBag,
  Clothing: Shirt,
  Entertainment: Film,
  Travel: Train,
  Health: HeartPulse,
  Other: CircleDot,
};

export function CategoryIcon({
  category,
  className = "w-4 h-4",
}: {
  category: ExpenseCategory;
  className?: string;
}) {
  const Icon = ICONS[category] || CircleDot;
  return <Icon className={className} />;
}

export function CategoryBadge({
  category,
  size = "sm",
}: {
  category: ExpenseCategory;
  size?: "sm" | "md";
}) {
  const meta = CATEGORY_META[category] || CATEGORY_META.Other;
  const pad = size === "md" ? "px-2.5 py-1 text-xs" : "px-2 py-0.5 text-[11px]";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full font-medium ${pad} ${meta.bgClass} ${meta.textClass}`}
    >
      <CategoryIcon category={category} className={size === "md" ? "w-3.5 h-3.5" : "w-3 h-3"} />
      <span>{category}</span>
    </span>
  );
}
