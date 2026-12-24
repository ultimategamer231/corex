-- The card says which version it shows. An open page used to learn its version from its
-- first question a moment later, so a stamp added in that moment was never shown.
create or replace function {{schema}}.guest_state(p_token_hash text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid := {{schema}}.device_guest(p_token_hash);
  -- Read before the card: a change in between makes the page ask once more, never less.
  v_version text := {{schema}}.guest_version(p_token_hash);
begin
  if v_id is null then
    return null;
  end if;
  return {{schema}}.guest_snapshot(v_id) || jsonb_build_object('version', v_version);
end;
$$;
