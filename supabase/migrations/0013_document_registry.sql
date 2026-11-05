-- A title deed checked against the Survey and Land Registration Bureau's record through the QR code printed on it:
-- the link, when it was checked, what the registry holds and whether it matches what was read from the deed.
alter table documents add column registry jsonb;
