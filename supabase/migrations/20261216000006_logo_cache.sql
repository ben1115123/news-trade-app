-- Cache for the `logo` edge function: one best-quality icon per allowlisted company domain.
-- Public read (they are public brand icons); only the service role writes.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('logos', 'logos', true, 524288, array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml', 'image/x-icon', 'image/vnd.microsoft.icon', 'image/gif'])
on conflict (id) do nothing;
