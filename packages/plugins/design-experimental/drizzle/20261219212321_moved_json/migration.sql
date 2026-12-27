UPDATE `edges` SET `moved_from` = NULL, `moved_why` = NULL WHERE `moved_from` IS NOT NULL OR `moved_why` IS NOT NULL;
