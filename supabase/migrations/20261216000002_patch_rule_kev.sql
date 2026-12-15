-- KEV summaries now start with "Patch by YYYY-MM-DD."; don't let that phrase add the 'patch' tag.
update private.news_tag_rules
set pattern = '\m(patch(es|ed)?(?! by \d)|security update|fixes|emergency update|patch tuesday)\M'
where category = 'cyber' and tag = 'patch';
