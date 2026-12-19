from fastapi import FastAPI, HTTPException, Query
import httpx

from app.research_service import search_papers

app = FastAPI(
    title="ResearchPilot",
    description="Autonomous Research Investigation and Evidence Verification System",
    version="1.0.0"
)


@app.get("/")
def home():
    return {
        "message": "Welcome to ResearchPilot!",
        "status": "running"
    }


@app.get("/health")
def health_check():
    return {
        "status": "healthy"
    }


@app.get("/research/search")
async def research_search(
    topic: str = Query(..., min_length=3),
    limit: int = Query(10, ge=1, le=25)
):
    try:
        results = await search_papers(topic, limit)
        return results

    except httpx.HTTPStatusError:
        raise HTTPException(
            status_code=502,
            detail="OpenAlex returned an error."
        )

    except httpx.RequestError:
        raise HTTPException(
            status_code=503,
            detail="Unable to connect to OpenAlex."
        )