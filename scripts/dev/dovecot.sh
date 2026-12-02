#!/bin/sh
# Serveur IMAP d'essai (Dovecot, sans droits d'administration) pour mettre le mode IMAP à l'épreuve.
# Usage : scripts/dev/dovecot.sh [dossier]   — écoute sur 127.0.0.1:11143, tout compte, mot de passe « demo ».
# BARE=1 masque les extensions (UIDPLUS, MOVE, CONDSTORE…) pour éprouver les chemins de secours.
DIR="${1:-/tmp/harfang-dovecot${BARE:+-nu}}" # chemin court : les sockets Unix ont une longueur limitée
BIN="${DOVECOT:-$(command -v dovecot || echo /opt/homebrew/opt/dovecot/sbin/dovecot)}"
ME="$(id -un)"; GRP="$(id -gn)"
PORT="${IMAP_TEST_PORT:-11143}"
CAPS=""
[ -n "$BARE" ] && CAPS="imap_capability = IMAP4rev1 LITERAL+ IDLE NAMESPACE CHILDREN"
mkdir -p "$DIR/run" "$DIR/state" "$DIR/mail"
cat > "$DIR/dovecot.conf" <<CONF
dovecot_config_version = 2.4.0
dovecot_storage_version = 2.4.0
base_dir = $DIR/run
state_dir = $DIR/state
log_path = $DIR/dovecot.log
protocols = imap sieve
$CAPS
default_vsz_limit = 9223372036854775807B
default_process_limit = 50
default_client_limit = 200
listen = 127.0.0.1
default_internal_user = $ME
default_internal_group = $GRP
default_login_user = $ME
auth_allow_cleartext = yes
auth_mechanisms = plain login
ssl = no
mail_driver = maildir
mail_home = $DIR/mail/%{user}
mail_path = ~/Maildir
mail_uid = $ME
mail_gid = $GRP
first_valid_uid = 1
passdb static {
  password = demo
}
userdb static {
}
service imap-login {
  chroot =
  inet_listener imap {
    port = $PORT
  }
  inet_listener imaps {
    port = 0
  }
}
service managesieve-login {
  chroot =
  inet_listener sieve {
    port = $((PORT + 3047))
  }
}
sieve_script personal {
  path = ~/sieve
  active_path = ~/.dovecot.sieve
}
service anvil {
  chroot =
}
# Les droits d'accès (RFC 4314), pour éprouver le partage d'un dossier ; sans fichier de droits, son propriétaire a tout.
mail_plugins {
  acl = yes
}
protocol imap {
  mail_plugins {
    imap_acl = yes
  }
}
acl_driver = vfile
namespace inbox {
  inbox = yes
  separator = /
  mailbox Drafts {
    special_use = \Drafts
    auto = subscribe
  }
  mailbox Sent {
    special_use = \Sent
    auto = subscribe
  }
  mailbox Trash {
    special_use = \Trash
    auto = subscribe
  }
  mailbox Junk {
    special_use = \Junk
    auto = subscribe
  }
  mailbox Archive {
    special_use = \Archive
    auto = subscribe
  }
}
CONF
exec "$BIN" -F -c "$DIR/dovecot.conf"
