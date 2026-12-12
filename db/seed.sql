-- Seed initial database values
-- Vehicles seeding (4 Cars, 4 Bikes, 4 Scooters)
INSERT OR IGNORE INTO vehicles (vehicle_id, name, type, brand, model, fuel_type, seats, transmission, rent_per_day, image, status) VALUES 
-- 4 Cars
('CAR101', 'Toyota Camry', 'Car', 'Toyota', '2024', 'Hybrid', 5, 'Automatic', 4500.00, '/uploads/toyota_camry.jpg', 'Available'),
('CAR102', 'Tesla Model 3', 'Car', 'Tesla', '2023', 'Electric', 5, 'Automatic', 6000.00, '/uploads/tesla_model_3.jpg', 'Available'),
('CAR103', 'Honda Civic', 'Car', 'Honda', '2023', 'Petrol', 5, 'Automatic', 3500.00, '/uploads/honda_civic.jpg', 'Available'),
('CAR104', 'Ford Mustang', 'Car', 'Ford', '2024', 'Petrol', 4, 'Automatic', 12000.00, '/uploads/ford_mustang.jpg', 'Available'),
-- 9 Indian Cars
('CAR105', 'Maruti Suzuki Swift', 'Car', 'Maruti Suzuki', '2024', 'Petrol', 5, 'Manual', 1800.00, '/uploads/car_maruti_swift.jpg', 'Available'),
('CAR106', 'Tata Nexon EV', 'Car', 'Tata', '2024', 'Electric', 5, 'Automatic', 2800.00, '/uploads/car_tata_nexon_ev.jpg', 'Available'),
('CAR107', 'Mahindra Thar', 'Car', 'Mahindra', '2024', 'Diesel', 4, 'Manual', 4200.00, '/uploads/car_mahindra_thar.jpg', 'Available'),
('CAR108', 'Mahindra XUV700', 'Car', 'Mahindra', '2024', 'Petrol', 7, 'Automatic', 4800.00, '/uploads/car_mahindra_xuv700.jpg', 'Available'),
('CAR109', 'Tata Harrier', 'Car', 'Tata', '2024', 'Diesel', 5, 'Automatic', 3900.00, '/uploads/car_tata_harrier.jpg', 'Available'),
('CAR110', 'Maruti Suzuki Ertiga', 'Car', 'Maruti Suzuki', '2024', 'Hybrid', 7, 'Manual', 2600.00, '/uploads/car_maruti_ertiga.jpg', 'Available'),
('CAR111', 'Tata Punch', 'Car', 'Tata', '2024', 'Petrol', 5, 'Manual', 1600.00, '/uploads/car_tata_punch.jpg', 'Available'),
('CAR112', 'Maruti Suzuki Baleno', 'Car', 'Maruti Suzuki', '2024', 'Petrol', 5, 'Automatic', 2000.00, '/uploads/car_maruti_baleno.jpg', 'Available'),
('CAR113', 'Mahindra Scorpio-N', 'Car', 'Mahindra', '2024', 'Diesel', 7, 'Manual', 4500.00, '/uploads/car_mahindra_scorpion.jpg', 'Available'),

-- 4 Bikes + 6 Popular Indian Bikes
('BIKE201', 'Yamaha R1', 'Bike', 'Yamaha', '2022', 'Petrol', 2, 'Manual', 2800.00, '/uploads/yamaha_r1.jpg', 'Available'),
('BIKE202', 'Harley Iron 883', 'Bike', 'Harley', '2021', 'Petrol', 2, 'Manual', 4500.00, '/uploads/harley_davidson.jpg', 'Available'),
('BIKE203', 'Kawasaki Ninja', 'Bike', 'Kawasaki', '2023', 'Petrol', 2, 'Manual', 5500.00, '/uploads/kawasaki_ninja.jpg', 'Available'),
('BIKE204', 'Classic 350', 'Bike', 'Royal Enfield', '2023', 'Petrol', 2, 'Manual', 1800.00, '/uploads/royal_enfield.jpg', 'Available'),
('BIKE205', 'Himalayan 450', 'Bike', 'Royal Enfield', '2024', 'Petrol', 2, 'Manual', 2200.00, '/uploads/bike_re_himalayan_450.jpg', 'Available'),
('BIKE206', 'Bajaj Dominar 400', 'Bike', 'Bajaj', '2024', 'Petrol', 2, 'Manual', 1500.00, '/uploads/bike_bajaj_dominar_400.jpg', 'Available'),
('BIKE207', 'KTM Duke 390', 'Bike', 'KTM', '2024', 'Petrol', 2, 'Manual', 2100.00, '/uploads/bike_ktm_duke_390.jpg', 'Available'),
('BIKE208', 'TVS Apache RR 310', 'Bike', 'TVS', '2024', 'Petrol', 2, 'Manual', 1900.00, '/uploads/bike_tvs_apache_rr310.jpg', 'Available'),
('BIKE209', 'Continental GT 650', 'Bike', 'Royal Enfield', '2024', 'Petrol', 2, 'Manual', 2600.00, '/uploads/bike_re_gt_650.jpg', 'Available'),
('BIKE210', 'Hero Xpulse 200 4V', 'Bike', 'Hero', '2024', 'Petrol', 2, 'Manual', 1100.00, '/uploads/bike_hero_xpulse_200.jpg', 'Available'),

-- 4 Scooters
('SCOOT301', 'Vespa Primavera', 'Scooter', 'Vespa', '2023', 'Petrol', 2, 'Automatic', 1500.00, '/uploads/vespa.jpg', 'Available'),
('SCOOT302', 'Honda Activa 6G', 'Scooter', 'Honda', '2024', 'Petrol', 2, 'Automatic', 800.00, '/uploads/honda_activa.jpg', 'Available'),
('SCOOT303', 'Burgman Street', 'Scooter', 'Suzuki', '2023', 'Petrol', 2, 'Automatic', 1100.00, '/uploads/suzuki_burgman.jpg', 'Available'),
('SCOOT304', 'Ather 450X', 'Scooter', 'Ather', '2024', 'Electric', 2, 'Automatic', 1300.00, '/uploads/ather_450x.jpg', 'Available');

-- Customers seeding
INSERT OR IGNORE INTO customers (customer_id, name, phone, email) VALUES 
(1, 'John Doe', '+1234567890', 'john@example.com'),
(2, 'Jane Smith', '+1987654321', 'jane@example.com'),
(3, 'Alex Johnson', '+1555123456', 'alex@example.com');

-- Rentals seeding (mocked rental history)
INSERT OR IGNORE INTO rentals (rental_id, customer_id, vehicle_id, pickup_date, return_date, total_days, total_amount, status) VALUES 
(1, 1, 'CAR101', '2026-06-01', '2026-06-05', 4, 18000.00, 'Returned'),
(2, 2, 'BIKE201', '2026-06-10', '2026-06-12', 2, 5600.00, 'Returned'),
(3, 3, 'CAR102', '2026-06-15', '2026-06-20', 5, 30000.00, 'Returned'),
(4, 1, 'SCOOT301', '2026-06-25', '2026-06-28', 3, 4500.00, 'Returned');

-- Admin seed user
INSERT OR IGNORE INTO admin_users (id, username, password_hash, full_name) VALUES 
(1, 'admin', '240be518fabd2724ddb6f04eeb1da5967448d7e831c08c8fa822809f74c720a9', 'System Administrator');
