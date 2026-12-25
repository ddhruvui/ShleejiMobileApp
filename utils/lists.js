import * as headersApi from "../api/headers";
import * as tasksApi from "../api/tasks";

/**
 * Put a reusable list into the todo: one task per item, due on `date`, under a
 * header named after the list (reused when there is one, so later additions
 * join it). The list itself is never used up.
 */
export async function addListToTodo(listName, items, date) {
  const key = listName.trim().toLowerCase();
  const existing = (await headersApi.getAll()).find(
    (h) => h.name.trim().toLowerCase() === key,
  );
  const header = existing ?? (await headersApi.create({ name: listName }));
  // One at a time so the tasks keep the list's order
  for (const name of items) {
    await tasksApi.create({
      name,
      headerId: header._id,
      notes: "",
      ecd: { type: "date", value: date },
    });
  }
}
