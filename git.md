git add .
git commit -m "main admin redeploy"
git push origin main
npm run build
npm run deploy
