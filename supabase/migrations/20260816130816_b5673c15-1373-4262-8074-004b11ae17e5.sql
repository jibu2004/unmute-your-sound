CREATE POLICY "tracks_objects_select_own" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'tracks' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "tracks_objects_insert_own" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'tracks' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "tracks_objects_update_own" ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'tracks' AND (storage.foldername(name))[1] = auth.uid()::text)
WITH CHECK (bucket_id = 'tracks' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "tracks_objects_delete_own" ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'tracks' AND (storage.foldername(name))[1] = auth.uid()::text);