-- Storage's remove() and list() read the object rows before acting on them, so deleting your own photos
-- needs a SELECT policy as well as DELETE. Public viewing of photos does not go through this (public bucket).
create policy "own folder read" on storage.objects for select to authenticated
  using (bucket_id = 'listing-photos' and (storage.foldername(name))[1] = auth.uid()::text);
