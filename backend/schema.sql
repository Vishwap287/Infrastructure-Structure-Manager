-- MySQL schema for Infrastructure Structure Manager (Tirunelveli District)
-- Safe to run repeatedly (CREATE DATABASE / TABLE IF NOT EXISTS)

CREATE DATABASE IF NOT EXISTS infrastructure_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE infrastructure_db;

CREATE TABLE IF NOT EXISTS hospitals (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  latitude DECIMAL(9, 6) NOT NULL,
  longitude DECIMAL(9, 6) NOT NULL
);

CREATE TABLE IF NOT EXISTS villages (
  id INT AUTO_INCREMENT PRIMARY KEY,
  village VARCHAR(255) NOT NULL,
  vlcode VARCHAR(32),
  taluk VARCHAR(100),
  area_type VARCHAR(32),
  population INT NOT NULL DEFAULT 0,
  households INT NOT NULL DEFAULT 0,
  area_km2 DECIMAL(10, 4) NOT NULL DEFAULT 0,
  pop_density DECIMAL(10, 1) NOT NULL DEFAULT 0,
  hospitals_inside INT NOT NULL DEFAULT 0,
  nearest_hosp_km DECIMAL(8, 3) NOT NULL DEFAULT 0,
  nearest_hosp_name VARCHAR(255),
  network_hosp_km DECIMAL(8, 3) NOT NULL DEFAULT 0,
  network_hosp_name VARCHAR(255),
  detour_ratio DECIMAL(6, 2) NOT NULL DEFAULT 1,
  village_to_road_km DECIMAL(8, 3) NOT NULL DEFAULT 0,
  main_road_km DECIMAL(8, 2) NOT NULL DEFAULT 0,
  road_density_km_km2 DECIMAL(8, 3) NOT NULL DEFAULT 0,
  poor_road_access BOOLEAN NOT NULL DEFAULT FALSE,
  priority_score DECIMAL(6, 2) NOT NULL DEFAULT 0,
  priority_level VARCHAR(40)
);

CREATE TABLE IF NOT EXISTS hospital_coverage (
  radius_km INT PRIMARY KEY,
  road_covered_pop INT NOT NULL,
  road_not_covered_pop INT NOT NULL,
  road_covered_pct DECIMAL(5, 2) NOT NULL,
  road_not_covered_pct DECIMAL(5, 2) NOT NULL,
  road_covered_units INT NOT NULL,
  road_not_covered_units INT NOT NULL,
  straight_line_covered_pct DECIMAL(5, 2) NOT NULL
);

CREATE TABLE IF NOT EXISTS census_2011_workers_undivided (
  segment VARCHAR(16) PRIMARY KEY,
  area_km2_pre2019 DECIMAL(10, 2) NOT NULL,
  total_population INT NOT NULL,
  total_workers INT NOT NULL,
  work_participation_pct DECIMAL(5, 2) NOT NULL,
  main_workers INT NOT NULL,
  marginal_workers INT NOT NULL,
  non_workers INT NOT NULL,
  cultivators INT NOT NULL,
  agricultural_labourers INT NOT NULL,
  household_industry INT NOT NULL,
  other_workers INT NOT NULL
);

CREATE TABLE IF NOT EXISTS taluk_disparity (
  taluk VARCHAR(100) PRIMARY KEY,
  populated_units INT NOT NULL,
  served_units INT NOT NULL,
  underserved_units INT NOT NULL,
  served_pct DECIMAL(5, 2) NOT NULL,
  underserved_pct DECIMAL(5, 2) NOT NULL,
  population INT NOT NULL,
  hospitals INT NOT NULL,
  phfr_per_10k DECIMAL(6, 2) NOT NULL,
  persons_per_hospital INT,
  pop_weighted_road_km DECIMAL(6, 2) NOT NULL
);

CREATE TABLE IF NOT EXISTS spatial_disparity_cv (
  indicator VARCHAR(100) PRIMARY KEY,
  unit VARCHAR(40),
  mean_value DECIMAL(10, 2) NOT NULL,
  std_dev DECIMAL(10, 2) NOT NULL,
  cv_pct DECIMAL(6, 2) NOT NULL,
  disparity_level VARCHAR(24) NOT NULL
);
