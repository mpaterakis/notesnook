package com.streetwriters.notesnook.datatypes;

import androidx.annotation.Keep;

@Keep
public class WidgetStyle {
    private int start;
    private int end;
    private boolean bold;
    private boolean italic;
    private boolean underline;
    private boolean strikethrough;
    private boolean superscript;
    private boolean subscript;

    public int getStart() { return start; }
    public int getEnd() { return end; }
    public boolean isBold() { return bold; }
    public boolean isItalic() { return italic; }
    public boolean isUnderline() { return underline; }
    public boolean isStrikethrough() { return strikethrough; }
    public boolean isSuperscript() { return superscript; }
    public boolean isSubscript() { return subscript; }
}
