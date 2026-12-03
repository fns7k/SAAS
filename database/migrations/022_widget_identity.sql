ALTER TABLE tenants
  ADD COLUMN widget_position text NOT NULL DEFAULT 'right' CHECK (widget_position IN ('left', 'right')),
  ADD COLUMN widget_launcher_label text CHECK (char_length(btrim(widget_launcher_label)) BETWEEN 1 AND 60);

GRANT UPDATE (widget_position, widget_launcher_label) ON tenants TO vitazza_runtime;
