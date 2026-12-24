#!/usr/bin/env bash
# Once, as root, on a new Linux server: lets GitHub Actions deploy to it. Can be pasted into a terminal.
(
set -euo pipefail
command -v docker >/dev/null || curl -fsSL https://get.docker.com | sh
command -v crontab >/dev/null || { apt-get update -q && apt-get install -yq cron; }
if [ "$(free -m | awk '/Swap/ {print $2}')" -lt 3000 ]; then
  fallocate -l 4G /swapfile-motivebox && chmod 600 /swapfile-motivebox && mkswap /swapfile-motivebox && swapon /swapfile-motivebox
  echo "/swapfile-motivebox none swap sw 0 0" >> /etc/fstab
fi
id motivebox >/dev/null 2>&1 || useradd -m -s /bin/bash motivebox
usermod -aG docker motivebox
install -d -o motivebox -g motivebox /opt/motivebox
install -d -m 700 -o motivebox -g motivebox /home/motivebox/.ssh
rm -f /root/motivebox-deploy /root/motivebox-deploy.pub
ssh-keygen -q -t ed25519 -N "" -C github-actions -f /root/motivebox-deploy
install -m 600 -o motivebox -g motivebox /root/motivebox-deploy.pub /home/motivebox/.ssh/authorized_keys
IP=$(curl -fsS4 https://api.ipify.org)
echo; echo "=== Checks"; free -m; df -h / | tail -1
echo "Something else on port 80 or 443: $(ss -Hltn '( sport = :80 or sport = :443 )' | wc -l)"
for host in openrouter.ai ghcr.io api.cloudflare.com; do
  curl -sS -m 10 -o /dev/null "https://$host" && echo "$host: ok" || echo "$host: NOT reachable"
done
echo; echo "=== SERVER_KNOWN_HOSTS"; echo "$IP $(cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub)"
echo; echo "=== SERVER_SSH_KEY (keep it secret)"; cat /root/motivebox-deploy
rm -f /root/motivebox-deploy /root/motivebox-deploy.pub
)
