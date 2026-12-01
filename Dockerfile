FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

# Copiar primero los .csproj para aprovechar la caché de capas al restaurar
COPY Culebrita.Core/Culebrita.Core.csproj Culebrita.Core/
COPY Culebrita.Web/Culebrita.Web.csproj Culebrita.Web/
RUN dotnet restore Culebrita.Web/Culebrita.Web.csproj

# Copiar código fuente y publicar en Release (sin --no-restore para que resuelva _framework/blazor.web.js)
COPY Culebrita.Core/ Culebrita.Core/
COPY Culebrita.Web/ Culebrita.Web/
RUN dotnet publish Culebrita.Web/Culebrita.Web.csproj -c Release -o /app/publish

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS final
WORKDIR /app

ENV ASPNETCORE_ENVIRONMENT=Production \
    DOTNET_RUNNING_IN_CONTAINER=true \
    PORT=8080

EXPOSE 8080

COPY --from=build /app/publish .
RUN mkdir -p /app/data && chmod 777 /app/data
ENTRYPOINT ["dotnet", "Culebrita.Web.dll"]
