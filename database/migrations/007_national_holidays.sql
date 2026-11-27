-- Brazilian national holidays used by the queue and chatbot rules.
-- Recurring dates are intentionally date-independent and can be disabled per company.
INSERT INTO holidays(name, holiday_date, recurring, active)
SELECT v.name, v.holiday_date::date, true, true
FROM (VALUES
  ('Confraternização Universal', '2000-01-01', true, true),
  ('Tiradentes', '2000-04-21', true, true),
  ('Dia do Trabalho', '2000-05-01', true, true),
  ('Independência do Brasil', '2000-09-07', true, true),
  ('Nossa Senhora Aparecida', '2000-10-12', true, true),
  ('Finados', '2000-11-02', true, true),
  ('Proclamação da República', '2000-11-15', true, true),
  ('Natal', '2000-12-25', true, true)
) AS v(name, holiday_date, recurring, active)
WHERE NOT EXISTS (SELECT 1 FROM holidays h WHERE lower(h.name)=lower(v.name));
