@echo off
chcp 65001 >nul
echo ========================================================
echo   ImportaciÃ³n de Datasets JSON a MongoDB con mongoimport
echo ========================================================
echo.
set /p MONGODB_URI="Ingrese la URI de MongoDB (ej. mongodb://localhost:27017/dondee_db): "

if "%MONGODB_URI%"=="" (
    set MONGODB_URI=mongodb://localhost:27017/dondee_db
)

echo.
echo Importando recintos (42 docs, incluye resenas[] embebidas)...
mongoimport --uri "%MONGODB_URI%" --collection recintos --file datasets_json/recintos.json --jsonArray --drop

echo Importando eventos (126 documentos)...
mongoimport --uri "%MONGODB_URI%" --collection eventos --file datasets_json/eventos.json --jsonArray --drop

echo Importando usuarios (13 documentos)...
mongoimport --uri "%MONGODB_URI%" --collection usuarios --file datasets_json/usuarios.json --jsonArray --drop

echo Importando reservas (8 documentos)...
mongoimport --uri "%MONGODB_URI%" --collection reservas --file datasets_json/reservas.json --jsonArray --drop


rem NOTA: coleccion 'resenas' eliminada. Las resenas ahora son subdocumentos
rem embebidos en recintos.resenas[] siguiendo el modelo documental de MongoDB.

echo.
echo ========================================================
echo   Â¡ImportaciÃ³n finalizada con Ã©xito!
echo ========================================================
pause

