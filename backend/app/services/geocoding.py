import httpx
from typing import Optional, Tuple

async def geocode_postal_code(postal_code: str) -> Optional[Tuple[float, float]]:
    """
    Geocode a Singapore postal code to latitude and longitude using OneMap API.
    
    Args:
        postal_code: 6-digit Singapore postal code
        
    Returns:
        Tuple of (latitude, longitude) or None if not found
    """
    if not postal_code or len(postal_code) != 6 or not postal_code.isdigit():
        return None
    
    try:
        async with httpx.AsyncClient() as client:
            # OneMap API for postal code search
            url = "https://www.onemap.gov.sg/api/common/elastic/search"
            params = {
                "searchVal": postal_code,
                "returnGeom": "Y",
                "getAddrDetails": "Y"
            }
            
            response = await client.get(url, params=params)
            response.raise_for_status()
            
            data = response.json()
            
            if data.get("found", 0) > 0:
                results = data.get("results", [])
                if results:
                    # Take the first result
                    result = results[0]
                    lat = float(result.get("LATITUDE", 0))
                    lng = float(result.get("LONGITUDE", 0))
                    return (lat, lng)
    
    except Exception as e:
        print(f"Geocoding error for postal code {postal_code}: {e}")
    
    return None