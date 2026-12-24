-- The app owner's own account carries the owner's mark: white on dark, black on light.
update public.app_listeners set verified = 3 where owner_account and verified <> 3;
