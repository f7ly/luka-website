-- The app owner has two accounts. Both are the owner's, and both have Special Access; their marks stay as they are.
update public.app_listeners set owner_account = true where id in (1, 6);
select public.app_set_special_access(id, true) from public.app_listeners where owner_account;
