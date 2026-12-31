-- Made by Farbod Yekta.
-- Hydraulic Pipe Network & Water-Hammer Analyzer - municipal network schema.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS nodes (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  elevation_m REAL NOT NULL,
  demand_m3_s REAL NOT NULL DEFAULT 0,
  fixed_head_m REAL
);

CREATE TABLE IF NOT EXISTS pipes (
  id TEXT PRIMARY KEY,
  from_node TEXT NOT NULL REFERENCES nodes(id),
  to_node TEXT NOT NULL REFERENCES nodes(id),
  length_m REAL NOT NULL,
  diameter_m REAL NOT NULL,
  roughness_m REAL NOT NULL DEFAULT 0.00026,
  has_pump INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS materials (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  youngs_modulus_pa REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS solutions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  iterations INTEGER NOT NULL,
  result_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT OR IGNORE INTO nodes VALUES
  ('R','Reservoir',0,0,62), ('A','A',4,0.018,NULL), ('B','B',6,0.022,NULL), ('C','C',9,0.016,NULL),
  ('D','D',3,0.020,NULL), ('E','E',5,0.026,NULL), ('F','F',8,0.014,NULL), ('T','Tank',12,0,NULL);

INSERT OR IGNORE INTO pipes VALUES
  ('P1','R','A',420,0.40,0.00026,1), ('P2','R','D',460,0.35,0.00026,0), ('P3','A','B',380,0.30,0.00026,0),
  ('P4','D','E',400,0.30,0.00026,0), ('P5','A','D',340,0.25,0.00026,0), ('P6','B','E',360,0.25,0.00026,0),
  ('P7','B','C',350,0.25,0.00026,0), ('P8','E','F',360,0.25,0.00026,0), ('P9','C','F',300,0.20,0.00026,0),
  ('P10','C','T',260,0.25,0.00026,0), ('P11','F','T',240,0.20,0.00026,0);

INSERT OR IGNORE INTO materials VALUES
  ('steel','Steel',200e9), ('ductile','Ductile iron',165e9), ('cast','Cast iron',100e9),
  ('pvc','PVC',3.0e9), ('hdpe','HDPE',0.8e9), ('concrete','Concrete',25e9);

-- Pressure head at every demand node for a stored solution is read from result_json;
-- the query below lists the network inventory with pipe lengths and diameters.
-- SELECT p.id, p.from_node, p.to_node, p.length_m, p.diameter_m FROM pipes p ORDER BY p.id;
