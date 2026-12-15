import type { Book, Category, Kind } from './domain'
import { byName } from './Select'

export function activeCategories(book: Book, kind: Kind) {
  return book.categories
    .filter(
      (category) =>
        !category.archived &&
        book.category_groups.some(
          (group) => group.id === category.group_id && !group.archived && group.kind === kind,
        ),
    )
    .sort(byName)
}

export function categoryPocket(book: Book, category: Category | undefined, date: string) {
  return book.accounts.find((pocket) => pocket.id === category?.pocket_id && pocket.opened <= date)
}
