-- Supabase Storage : unique stockage des fichiers de l'application.
--
-- `story-assets` contient les illustrations (couvertures, décors, calques des personnages).
-- Bucket public : chaque fichier est lisible par son URL.
-- Aucune politique n'est créée sur storage.objects : les clients ne peuvent ni lister,
-- ni envoyer, ni remplacer, ni supprimer de fichiers. L'envoi est une opération
-- privilégiée, réalisée hors du navigateur avec la clé secrète (scripts/upload-assets.mjs).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'story-assets',
  'story-assets',
  true,
  10485760,
  array['image/svg+xml', 'image/webp', 'image/avif', 'image/png', 'image/jpeg']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
