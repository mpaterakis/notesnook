package com.streetwriters.notesnook.datatypes;

import androidx.annotation.Keep;

@Keep
public class WidgetLine {
    private String text;
    private boolean checked;
    private String marker;
    private java.util.List<WidgetStyle> styles;

    public String getText() { return text; }
    public boolean isChecked() { return checked; }
    public String getMarker() { return marker; }
    public java.util.List<WidgetStyle> getStyles() { return styles; }
}
