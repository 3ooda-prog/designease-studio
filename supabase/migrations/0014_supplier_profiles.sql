-- Supplier profiles: a website alongside the contact details, so a stockist's own catalogue can be found again.
alter table suppliers add column if not exists website text;
