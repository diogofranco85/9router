docker stop 9router
docker rm 9router
if [ -z "${NPM_TOKEN:-}" ] && [ -f .npmrc ]; then
  NPM_TOKEN="$(awk -F= '/npm.pkg.github.com\/:_authToken=/{print $2}' .npmrc)"
  export NPM_TOKEN
fi
if [ -z "${NPM_TOKEN:-}" ]; then
  echo "Set NPM_TOKEN (GitHub Packages read:packages) before building." >&2
  exit 1
fi
DOCKER_BUILDKIT=1 docker build --secret id=npm_token,env=NPM_TOKEN -t 9router .
docker run -d --name 9router -p 20128:20128 --env-file .env -v 9router-data:/app/data 9router