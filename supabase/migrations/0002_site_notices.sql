-- v2.4: pop-up site notices are stored in SITE_NOTICES (admin → Notice).
-- Staff / managers who have the Notice tab may save them (admins always could).
create or replace function public.tour_merge_site_config(patch jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare result jsonb; cur jsonb; k text; sub text; tab text;
begin
  if not public.tour_is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  if not public.tour_is_admin() then
    select data into cur from public.tour_site_config where id = 1;
    for k in select jsonb_object_keys(coalesce(patch, '{}'::jsonb)) loop
      if k = 'SETTINGS_OVERRIDES' then
        for sub in
          select x from jsonb_object_keys(case when jsonb_typeof(patch -> k) = 'object' then patch -> k else '{}'::jsonb end) x
          union select x from jsonb_object_keys(case when jsonb_typeof(cur -> k) = 'object' then cur -> k else '{}'::jsonb end) x
        loop
          if (patch -> k -> sub) is distinct from (cur -> k -> sub) then
            tab := case sub when 'company' then 'contact' when 'messengers' then 'links' when 'social' then 'links'
                            when 'affiliate' then 'affiliates' when 'guests' then 'homestats' when 'stats' then 'homestats'
                            when 'vehicles' then 'vehicles' when 'currencies' then 'currencies' end;
            if tab is null or not public.tour_can(tab) then raise exception 'forbidden: %', sub using errcode = '42501'; end if;
          end if;
        end loop;
      else
        tab := case k when 'I18N_OVERRIDES' then 'content' when 'BRAND_LOGO' then 'brand' when 'BRAND_COMPANY' then 'brand'
                      when 'BRAND_SYSTEM' then 'brand' when 'BRAND_TAGLINE' then 'brand' when 'FONT' then 'font'
                      when 'ADMIN_NOTICE' then 'notice' when 'SITE_NOTICES' then 'notice' when 'IMAGE_OVERRIDES' then 'images' when 'PRICES' then 'prices'
                      when 'EMAIL_TEMPLATES' then 'emails' when 'PAYMENTS' then 'payments' when 'TOUR_HOURS' then 'booking'
                      when 'SOCIAL_LINKS' then 'links' when 'FX_MODE' then 'currencies' when 'VEHICLES' then 'vehicles'
                      when 'SOUND_SETTINGS' then 'notifications' end;
        if tab is null or not public.tour_can(tab) then raise exception 'forbidden: %', k using errcode = '42501'; end if;
      end if;
    end loop;
  end if;
  update public.tour_site_config
     set data = data || coalesce(patch, '{}'::jsonb), updated_at = now(), updated_by = auth.uid()
   where id = 1
  returning data into result;
  return result;
end $$;
revoke all on function public.tour_merge_site_config(jsonb) from public, anon;
grant execute on function public.tour_merge_site_config(jsonb) to authenticated;
