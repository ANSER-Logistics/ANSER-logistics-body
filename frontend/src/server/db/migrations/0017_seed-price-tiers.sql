-- Custom SQL migration file, put your code below! ---- #65: chỉ 3 mức Hoàng Phát đã xác nhận (18/09). Cấp 3 / online: INSERT sau, không cần migration.
INSERT INTO "price_tiers" ("code", "name", "sort_order") VALUES
	('retail', 'Bán lẻ', 1),
	('agent_1', 'Đại lý cấp 1', 2),
	('agent_2', 'Đại lý cấp 2', 3);
