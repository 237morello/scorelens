import httpx
from prisma import Prisma

# Instance unique partagée par toute l'app — connectée/déconnectée dans le lifespan de main.py.
#
# timeout étendu : le client Python communique en local avec le moteur Prisma (process
# Rust), qui lui-même interroge Postgres via le pooler Supabase distant (latence élevée,
# ~700-1000ms par round-trip mesurée). Le timeout HTTP local par défaut est trop court
# pour les requêtes qui renvoient plusieurs centaines de lignes avec relations incluses —
# elles peuvent légitimement prendre 20-30s sur ce lien, et le client abandonnait avant
# que le moteur ait fini (httpx.ReadTimeout, qui remonte en 500 côté FastAPI et se
# manifeste comme une fausse erreur CORS côté navigateur).
db = Prisma(http={"timeout": httpx.Timeout(60.0)})
