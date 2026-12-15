-- "gota" follows the device; "dark" and "light" hold whatever it says.
alter table app_user add column theme text not null default 'gota' check (theme in ('gota', 'dark', 'light'));
