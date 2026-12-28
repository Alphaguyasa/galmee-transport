-- tr_late_back uses only built-in operators: a fixed, empty search path, as every other function has.
alter function private.tr_late_back(uuid, timestamptz, date) set search_path = '';
