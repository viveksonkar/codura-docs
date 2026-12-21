#!/bin/sh
# One-shot setup for the local `wp` profile (M4-02): install WordPress, activate the plugin, point
# it at the demo Tenant's dev-only WordPress Channel Key, and create a page with the inline block.
set -eu
WP="wp --path=/var/www/html --allow-root"

for i in $(seq 1 60); do
  if $WP db check >/dev/null 2>&1; then break; fi
  sleep 2
done

if ! $WP core is-installed >/dev/null 2>&1; then
  $WP core install --url="${WP_URL}" --title="Codura WP demo" --admin_user=admin \
    --admin_password="${WP_ADMIN_PASSWORD}" --admin_email=admin@wp.test --skip-email
fi
$WP plugin activate codura-docs-chat
$WP option update codura_chat_options --format=json "{\"api_url\":\"${CODURA_API_URL}\",\"channel_key\":\"${CODURA_WP_KEY}\",\"mode\":\"launcher\",\"position\":\"right\",\"title\":\"\",\"accent\":\"\",\"language\":\"auto\",\"show_on\":\"exclude\",\"include_pages\":\"\",\"exclude_pages\":\"inline-help\"}"
if ! $WP post list --post_type=page --name=inline-help --field=ID | grep -q .; then
  $WP post create --post_type=page --post_status=publish --post_title="Inline help" --post_name=inline-help \
    --post_content='<!-- wp:codura/chat {"height":560} /-->'
  $WP post create --post_type=page --post_status=publish --post_title="Shortcode help" --post_name=shortcode-help \
    --post_content='[codura_chat lang="hi" height="560"]'
fi
$WP rewrite structure '/%postname%/' >/dev/null
echo "WordPress ready at ${WP_URL} (admin / ${WP_ADMIN_PASSWORD})"
