// server.js (MODIFIED for Theatres and Multiple Images)

const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// --- Configuration ---
const THEATRE_DB_FILE = path.join(__dirname, 'theatre_data.json');
const THEATRE_TYPES = ['Couple', 'PrivateTheatre', 'Birthday'];

// --- Database Simulation: Load/Save JSON File ---
const getTheatreDB = () => {
    if (!fs.existsSync(THEATRE_DB_FILE)) {
        // Initialize the database with required theatre types
        const initialDB = THEATRE_TYPES.map(name => ({
            id: name.toLowerCase(), // Use lowercase name as ID
            name: name,
            images: []
        }));
        saveTheatreDB(initialDB);
        return initialDB;
    }
    try {
        const data = fs.readFileSync(THEATRE_DB_FILE);
        return JSON.parse(data);
    } catch (e) {
        console.error("Error reading JSON file, initializing with empty data:", e);
        return THEATRE_TYPES.map(name => ({ id: name.toLowerCase(), name: name, images: [] }));
    }
};

const saveTheatreDB = (data) => {
    fs.writeFileSync(THEATRE_DB_FILE, JSON.stringify(data, null, 2));
};

// --- Middlewares ---
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET,POST,PUT'); // Added PUT
    res.header('Access-Control-Allow-Headers', 'Content-Type, X-Requested-With');
    next();
});
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// --- Multer Storage Configuration ---
const storage = multer.diskStorage({
    destination: (req, file, cb) => { cb(null, 'uploads/'); },
    filename: (req, file, cb) => {
        // Filename: THEATREID-UNIQUEID-original.jpg
        const theatreId = req.body.theatreId || 'unknown'; // Get ID from body for upload
        const uniqueId = crypto.randomBytes(4).toString('hex');
        const extension = path.extname(file.originalname);
        cb(null, `${theatreId}-${uniqueId}${extension}`);
    }
});
const upload = multer({ storage: storage });

// ------------------------------------------
// --- API ENDPOINT 1: GET ALL THEATRE DATA ---
// ------------------------------------------
app.get('/api/theatres', (req, res) => {
    const db = getTheatreDB();
    // For retrieval, we send the full public URL for each image
    const theatresWithUrls = db.map(theatre => ({
        ...theatre,
        images: theatre.images.map(img => ({
            ...img,
            imageUrl: `http://localhost:${PORT}/uploads/${img.filePath}`
        }))
    }));
    res.status(200).json({ success: true, theatres: theatresWithUrls });
});


// ------------------------------------------
// --- API ENDPOINT 2: UPLOAD/REPLACE IMAGE (PUT) ---
// ------------------------------------------
app.put('/api/theatre/:theatreId/image/:imageId', upload.single('newImageFile'), (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ success: false, message: 'No file uploaded.' });
        }

        const theatreId = req.params.theatreId.toLowerCase();
        const imageId = req.params.imageId; // This is the ID of the image slot to replace (e.g., '1', '2', or '3')
        const newFilePath = req.file.filename;

        const db = getTheatreDB();
        const theatreIndex = db.findIndex(t => t.id === theatreId);

        if (theatreIndex === -1) {
            // Since we initialize the DB, this shouldn't happen, but good practice
            fs.unlinkSync(path.join(__dirname, 'uploads', newFilePath)); // Delete the newly uploaded file
            return res.status(404).json({ success: false, message: 'Theatre type not found.' });
        }
        
        const theatre = db[theatreIndex];
        const imageIndex = theatre.images.findIndex(img => img.id === imageId);

        // Define the new image object
        const newImage = {
            id: imageId,
            name: req.file.originalname,
            filePath: newFilePath,
            uploadDate: new Date().toISOString()
        };

        if (imageIndex !== -1) {
            // Existing image: REPLACE and DELETE OLD FILE
            const oldFilePath = theatre.images[imageIndex].filePath;
            theatre.images[imageIndex] = newImage;
            
            // Clean up: Delete the old physical file
            fs.unlink(path.join(__dirname, 'uploads', oldFilePath), (err) => {
                if (err) console.error("Could not delete old file:", oldFilePath, err);
            });
            
            saveTheatreDB(db);
            return res.status(200).json({ success: true, message: `Image ${imageId} for ${theatre.name} updated.`, imageUrl: `http://localhost:${PORT}/uploads/${newFilePath}` });

        } else {
            // New image for an empty slot: ADD
            theatre.images.push(newImage);
            saveTheatreDB(db);
            return res.status(201).json({ success: true, message: `New image added as slot ${imageId} for ${theatre.name}.`, imageUrl: `http://localhost:${PORT}/uploads/${newFilePath}` });
        }

    } catch (error) {
        console.error("Upload/Update Error:", error);
        res.status(500).json({ success: false, message: 'Server error during update.' });
    }
});


// --- Start Server ---
app.listen(PORT, () => {
    console.log(`🚀 Server running on http://localhost:${PORT}`);
    console.log(`To test, open http://localhost:${PORT} or your hosting URL in a browser.`);
});

