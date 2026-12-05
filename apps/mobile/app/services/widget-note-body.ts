import { parseDocument } from "htmlparser2";
import { isEncryptedContent, Note } from "@notesnook/core";
import { db } from "../common/database";

export type WidgetLine = { text: string; checked: boolean; marker?: string };

// Keep each note's widget update small enough for Android's RemoteViews transaction.
const MAX_WIDGET_BODY_LENGTH = 8000;
const BLOCKS = new Set([
  "p",
  "div",
  "li",
  "blockquote",
  "pre",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6"
]);

export async function getWidgetBody(note: Note): Promise<WidgetLine[]> {
  if (!note.contentId || note.locked) return [];
  const content = await db.content.get(note.contentId);
  if (
    !content ||
    content.locked ||
    isEncryptedContent(content) ||
    typeof content.data !== "string"
  )
    return [];

  const lines: WidgetLine[] = [];
  let text = "";
  let checked = false;
  let marker: string | undefined;
  let length = 0;
  const listNumbers = new WeakMap<object, number>();
  const flush = () => {
    const value = text.trim();
    if (value && length < MAX_WIDGET_BODY_LENGTH) {
      const truncated = value.slice(0, MAX_WIDGET_BODY_LENGTH - length);
      lines.push({ text: truncated, checked, marker });
      length += truncated.length;
      marker = undefined;
    }
    text = "";
  };
  const visit = (node: any, inCheckedItem = false) => {
    if (length >= MAX_WIDGET_BODY_LENGTH) return;
    if (["script", "style"].includes(node.name)) return;
    if (node.type === "text") {
      text += node.data || "";
      return;
    }
    if (node.type !== "tag") {
      for (const child of node.children || []) visit(child, inCheckedItem);
      return;
    }
    if (["img", "iframe"].includes(node.name)) return;
    if (node.name === "br") {
      flush();
      checked = inCheckedItem;
      return;
    }
    const isBlock =
      BLOCKS.has(node.name) || node.name === "ul" || node.name === "ol";
    if (isBlock) flush();
    let itemChecked = inCheckedItem;
    if (node.name === "li") {
      const classes = (node.attribs?.class || "").split(/\s+/);
      const parent = node.parent;
      const listClasses = (parent?.attribs?.class || "").split(/\s+/);
      const isChecklist =
        listClasses.includes("checklist") ||
        listClasses.includes("simple-checklist") ||
        classes.includes("checklist--item") ||
        classes.includes("simple-checklist--item");
      itemChecked = classes.includes("checked");
      if (isChecklist) {
        marker = itemChecked ? "\u2611 " : "\u2610 ";
      } else if (parent?.name === "ol") {
        const previous = listNumbers.get(parent) ??
          (Number.parseInt(parent.attribs?.start || "1", 10) - 1);
        const explicit = Number.parseInt(node.attribs?.value || "", 10);
        const number = Number.isFinite(explicit) ? explicit : previous + 1;
        listNumbers.set(parent, number);
        marker = `${number}. `;
      } else if (parent?.name === "ul") {
        marker = "\u2022 ";
      }
    }
    checked = itemChecked;
    for (const child of node.children || []) visit(child, itemChecked);
    if (isBlock) flush();
    checked = inCheckedItem;
    if (node.name === "li") marker = undefined;
  };
  visit(parseDocument(content.data));
  flush();
  return lines;
}
