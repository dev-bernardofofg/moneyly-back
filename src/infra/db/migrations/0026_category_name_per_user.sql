CREATE UNIQUE INDEX IF NOT EXISTS "categories_user_name_unique" ON "categories" USING btree ("user_id", lower("name"));
