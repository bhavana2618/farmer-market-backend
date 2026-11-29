const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const multer = require('multer');
global.WebSocket = require('ws'); const { createClient } = require('@supabase/supabase-js');

const app = express();
app.use(cors());
app.use(express.json());

// Setup Real-Time WebSockets (Socket.io)
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

// Connect to your Supabase project
const SUPABASE_URL = 'https://jzruobjdzksypjfgnysw.supabase.co';
const SUPABASE_KEY = 'sb_publishable_TQwKA4WyGQJ_8zIEhsZzg_wVQVKGdm';
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

// Image upload memory handler
const upload = multer({ storage: multer.memoryStorage() });

// 1. Health Check Route
app.get('/', (req, res) => {
  res.send('🌾 Local Farmer Market Real-Time Backend is LIVE!');
});

// 2. Get Crops (Supports filtering by Location!)
app.get('/api/crops', async (req, res) => {
  const { location } = req.query;
  let query = supabase.from('crops').select('*').order('created_at', { ascending: false });

  if (location) {
    query = query.ilike('location_name', `%${location}%`);
  }

  const { data, error } = await query;
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

// 3. Add Crop + Upload Image + Send Real-Time Alert
app.post('/api/crops', upload.single('image'), async (req, res) => {
  try {
    const { farmer_name, farmer_phone, crop_name, price, quantity, latitude, longitude, location_name } = req.body;
    let image_url = '';

    // Upload crop photo to Supabase Storage
    if (req.file) {
      const fileName = `${Date.now()}_${req.file.originalname}`;
      const { error: uploadError } = await supabase.storage
        .from('crop-images')
        .upload(fileName, req.file.buffer, { contentType: req.file.mimetype });

      if (uploadError) throw uploadError;

      const { data: publicUrlData } = supabase.storage.from('crop-images').getPublicUrl(fileName);
      image_url = publicUrlData.publicUrl;
    }

    // Save crop details + GPS location to Database
    const { data, error } = await supabase
      .from('crops')
      .insert([{ farmer_name, farmer_phone, crop_name, price, quantity, image_url, latitude, longitude, location_name }])
      .select();

    if (error) throw error;

    // REAL-TIME MAGIC: Broadcast to all connected phones immediately!
    io.emit('new_crop_added', data);

    res.status(201).json({ message: 'Crop listed live!', crop: data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

io.on('connection', (socket) => {
  console.log('📱 User connected to live market:', socket.id);
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));
