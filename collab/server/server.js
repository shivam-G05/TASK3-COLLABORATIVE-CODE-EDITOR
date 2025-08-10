// server/server.js
require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const mongoose = require('mongoose');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' } // dev only - tighten in production
});

// MongoDB connection
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/collab';
mongoose.connect(MONGODB_URI, { useNewUrlParser: true, useUnifiedTopology: true })
  .then(()=> console.log('MongoDB connected'))
  .catch(err => console.error('MongoDB connection error:', err));

// Mongoose schema/model
const DocumentSchema = new mongoose.Schema({
  _id: String,
  content: { type: String, default: '' },
  updatedAt: { type: Date, default: Date.now }
});
const Document = mongoose.model('Document', DocumentSchema);

// Simple REST endpoint to fetch/create a doc
app.get('/api/docs/:id', async (req, res) => {
  const id = req.params.id;
  let doc = await Document.findById(id);
  if (!doc) {
    doc = new Document({ _id: id, content: '' });
    await doc.save();
  }
  res.json(doc);
});

// Socket.IO real-time handling
io.on('connection', (socket) => {
  console.log('socket connected', socket.id);

  socket.on('join', async (docId) => {
    socket.join(docId);
    let doc = await Document.findById(docId);
    if (!doc) {
      doc = new Document({ _id: docId, content: '' });
      await doc.save();
    }
    // send initial content to the joining client
    socket.emit('init', doc.content);
  });

  // naive: clients send full content; server broadcasts to others and persists
  socket.on('content-change', async ({ docId, content }) => {
    socket.to(docId).emit('remote-change', content);
    try {
      await Document.findByIdAndUpdate(docId, { content, updatedAt: new Date() }, { upsert: true });
    } catch (err) {
      console.error('Failed to save document:', err);
    }
  });

  socket.on('disconnect', () => {
    // cleanup if needed
  });
});

// start server
const PORT = process.env.PORT || 4000;
server.listen(PORT, () => console.log(`Server listening on port ${PORT}`));
