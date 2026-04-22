#!/bin/bash
# Start the full stack: backend (Docker) + frontend (local Expo)

echo "Starting backend services (Docker)..."
docker compose -f backend/docker-compose.yml up -d --build

echo "Waiting for API to be ready (seeding may take a few minutes on first run)..."
elapsed=0
until curl -s http://localhost:8000/health > /dev/null 2>&1; do
  sleep 3
  elapsed=$((elapsed + 3))
  if [ $((elapsed % 15)) -eq 0 ]; then
    echo "  Still waiting... (${elapsed}s) — checking container logs:"
    docker compose -f backend/docker-compose.yml logs --tail 2 api 2>&1 | grep -v "^$"
  fi
done
echo "Backend ready at http://localhost:8000"

echo "Starting frontend..."
cd frontend && npx expo start --web
