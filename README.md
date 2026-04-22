# Park Smart

*Developed as a part of the Group Project for SC2006.*

## THIS PROJECT PERFORMS THE FOLLOWING JOBS:
- **Distributed Ingestion**: Orchestrates high-frequency collection from 3+ Government APIs (LTA, HDB, URA), synchronizing real-time availability every 60 seconds.
- **Geospatial Analysis**: Leverages PostGIS to discover local POIs (Hawker Centres, MRTs, Malls) within an 800m walkable radius of any selected carpark.
- **Smart Recommendation**: Employs a Multi-Criteria Optimization (MCO) engine to rank carparks based on personalized user preferences for Price, Proximity, and Type.
- **Predictive Forecasting**: Provides automated 24-hour availability trends to help users decide *when* to drive, not just *where* to park.

## CORE FEATURES
- **Intelligent Preference Weighting**: A proprietary scoring algorithm that balances competing priorities based on user-defined weights.
  - **Price Awareness**: Dynamically factors in HDB/URA parking rates and free-parking windows.
  - **Proximity Optimization**: Calculates walking distances to user-specified destinations.
  - **Carpark Type Filtering**: Distinguishes between Surface, Basement, and Multi-Story carparks.
- **Interactive Map Discovery**: A high-performance Map interface visualizing thousands of carparks across Singapore with real-time lot occupancy indicators.
- **Local Context Explorer**: Instant visibility into the lifestyle context of a destination, showing nearby amenities for informed parking decisions.
- **Seamless Cross-Platform UI**: Built with Expo for native mobile performance combined with Zustand for atomic, lag-free state synchronization.

## PROJECT STRUCTURE
- **backend/**: FastAPI server, Celery workers, and TimescaleDB/PostGIS logic.
- **frontend/**: React Native (Expo) mobile application.
- **docker-compose.yml**: Full-stack container orchestration.
- **start.sh**: Shell script for one-click environment setup.
- **README.md**: User-facing documentation and project architecture.

## HOW IT WORKS
1. **Extraction**: Background workers (Celery/Redis) pull live feeds from government APIs to maintain 100% data freshness.
2. **Indexing**: PostGIS spatial layers index carpark coordinates and amenity locations for high-speed POI discovery.
3. **Synthesis**: The MCO Engine processes user filters (Night/Free Parking) and preference weights to calculate a unified recommendation score.
4. **Delivery**: The React Native frontend consumes the optimized API endpoints to provide a real-time, interactive exploration experience.

## TECH STACK
- **Frontend**: React Native, Expo, Zustand, React Native Maps, Axios.
- **Backend**: FastAPI, SQLAlchemy 2.0 (PostGIS), Celery, Redis, httpx.
- **Database**: TimescaleDB (Postgres 16) for high-performance time-series data.
- **DevOps**: Docker, Docker Compose, GitHub Actions (CI/CD).

## DEMO VIDEO
[![Park Smart Demo Video](https://img.youtube.com/vi/UGOZ2KGsVE0/0.jpg)](https://www.youtube.com/watch?v=UGOZ2KGsVE0)
*Click the image above to watch the full system demonstration on YouTube.*
