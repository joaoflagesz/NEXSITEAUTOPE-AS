@echo off
cd /d %~dp0
echo Abrindo servidor local em http://localhost:5500
echo Se o Windows perguntar, permita o Python na rede privada.
python -m http.server 5500
pause
