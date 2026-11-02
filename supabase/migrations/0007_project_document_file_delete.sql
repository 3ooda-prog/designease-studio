-- people who can edit a project can remove its stored documents (needed when a project is deleted)
create policy "project documents delete" on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and private.can_edit_project(((storage.foldername(name))[1])::uuid));
