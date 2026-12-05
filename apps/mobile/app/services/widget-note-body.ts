import { parseDocument } from "htmlparser2";
import { isEncryptedContent, Note } from "@notesnook/core";
import { db } from "../common/database";

export type WidgetStyle = {
  start: number;
  end: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strikethrough: boolean;
  superscript: boolean;
  subscript: boolean;
};
type ActiveStyle = Omit<WidgetStyle, "start" | "end">;
export type WidgetLine = {
  text: string;
  checked: boolean;
  marker?: string;
  styles?: WidgetStyle[];
};

// Keep each note's widget update small enough for Android's RemoteViews transaction.
const MAX_WIDGET_BODY_LENGTH = 8000;
const PLAIN_STYLE: ActiveStyle = {
  bold: false,
  italic: false,
  underline: false,
  strikethrough: false,
  superscript: false,
  subscript: false
};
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
  let styles: WidgetStyle[] = [];
  let length = 0;
  const listNumbers = new WeakMap<object, number>();
  const flush = () => {
    const value = text.trim();
    if (value && length < MAX_WIDGET_BODY_LENGTH) {
      const truncated = value.slice(0, MAX_WIDGET_BODY_LENGTH - length);
      const leading = text.length - text.trimStart().length;
      const end = leading + truncated.length;
      const lineStyles = styles.flatMap((style) => {
        const start = Math.max(style.start, leading);
        const stop = Math.min(style.end, end);
        return stop > start
          ? [{ ...style, start: start - leading, end: stop - leading }]
          : [];
      });
      lines.push({ text: truncated, checked, marker, styles: lineStyles });
      length += truncated.length;
      marker = undefined;
    }
    text = "";
    styles = [];
  };
  const visit = (
    node: any,
    inCheckedItem = false,
    style: ActiveStyle = PLAIN_STYLE
  ) => {
    if (length >= MAX_WIDGET_BODY_LENGTH) return;
    if (["script", "style"].includes(node.name)) return;
    if (node.type === "text") {
      const value = node.data || "";
      const start = text.length;
      text += value;
      if (value && Object.values(style).some(Boolean)) {
        const previous = styles[styles.length - 1];
        if (
          previous?.end === start &&
          previous.bold === style.bold &&
          previous.italic === style.italic &&
          previous.underline === style.underline &&
          previous.strikethrough === style.strikethrough &&
          previous.superscript === style.superscript &&
          previous.subscript === style.subscript
        ) {
          previous.end = text.length;
        } else {
          styles.push({ start, end: text.length, ...style });
        }
      }
      return;
    }
    if (node.type !== "tag") {
      for (const child of node.children || [])
        visit(child, inCheckedItem, style);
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
    const itemStyle: ActiveStyle = {
      bold: style.bold || node.name === "strong" || node.name === "b",
      italic: style.italic || node.name === "em" || node.name === "i",
      underline: style.underline || node.name === "u",
      strikethrough:
        style.strikethrough ||
        node.name === "s" ||
        node.name === "strike" ||
        node.name === "del",
      superscript: style.superscript || node.name === "sup",
      subscript: style.subscript || node.name === "sub"
    };
    for (const child of node.children || [])
      visit(child, itemChecked, itemStyle);
    if (isBlock) flush();
    checked = inCheckedItem;
    if (node.name === "li") marker = undefined;
  };
  visit(parseDocument(content.data));
  flush();
  return lines;
}
