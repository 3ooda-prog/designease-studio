-- the shop or apartment number for interior projects in a larger building (for example "BF-02"), so a plan of the
-- whole floor is traced for this unit alone and its neighbours become its surroundings
alter table projects add column unit text;
