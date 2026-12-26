export const CATEGORY_ICONS = [
  "ShoppingBasket",
  "Sprout",
  "Leaf",
  "Flower2",
  "Trees",
  "Carrot",
  "Apple",
  "Cherry",
  "Wheat",
  "Milk",
  "Fish",
  "Coffee",
  "Cake",
  "Cookie",
  "Utensils",
  "CookingPot",
  "CupSoda",
  "Package",
  "Shirt",
  "Smartphone",
  "Monitor",
  "BookOpen",
  "PawPrint",
  "Dumbbell",
  "Bike",
  "Baby",
  "Heart",
  "Gift",
  "House",
  "ClipboardList",
  "Stethoscope",
] as const;

export type CategoryIcon = (typeof CATEGORY_ICONS)[number];

export function isCategoryIcon(value: string): value is CategoryIcon {
  return CATEGORY_ICONS.some((icon) => icon === value);
}
