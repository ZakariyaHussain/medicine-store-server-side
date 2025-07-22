require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { MongoClient, ServerApiVersion, ObjectId } = require('mongodb');


const app = express();
const PORT = process.env.PORT || 5000;
//payment
const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);

//middleware
app.use(cors());               // allow cross‑origin requests
app.use(express.json());       // parse JSON payloads


//uri
const uri = `mongodb+srv://${process.env.MEDICINE_USER}:${process.env.MEDICINE_PASSWORD}@cluster0.pcc1stx.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;

// Create a MongoClient with a MongoClientOptions object to set the Stable API version
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  }
});

async function run() {
  try {
    // Connect the client to the server	(optional starting in v4.7)
    await client.connect();

    //database connect
    const db = client.db('medicine-store');
    const medicineCollection = db.collection('medicines');
    const feedbackCollection = db.collection('feedback');

    // POST medicine
    app.post('/medicines', async (req, res) => {
      const medicine = req.body;
      const result = await medicineCollection.insertOne(medicine);
      res.send(result);
    });

    // GET all medicines
    app.get('/medicines', async (req, res) => {
      const cursor = medicineCollection.find();
      const medicines = await cursor.toArray();
      res.send(medicines);
    });

    // GET a single medicine
    app.get('/medicines/:id', async (req, res) => {
      const id = req.params.id;
      const result = await medicineCollection.findOne({ _id: new ObjectId(id) });
      //const medicines = await cursor.toArray();
      res.send(result);
    });


    // GET category-wise count of medicines with one image per category
    app.get('/category-stats', async (req, res) => {
      try {
        const result = await medicineCollection.aggregate([
          {
            $group: {
              _id: "$category",
              count: { $sum: 1 },
              image: { $first: "$image" } // gets the first image from this category
            }
          },
          {
            $project: {
              _id: 0,
              category: "$_id",
              count: 1,
              image: 1
            }
          }
        ]).toArray();

        res.send(result);
      } catch (error) {
        console.error("Aggregation error:", error);
        res.status(500).send({ error: "Internal Server Error" });
      }
    });

    // GET discounted medicines
    app.get('/discounted-medicines', async (req, res) => {
      try {
        const discounted = await medicineCollection.find({ discount: { $gt: 0 } }).toArray();
        res.send(discounted);
      } catch (error) {
        console.error("Error fetching discounted medicines:", error);
        res.status(500).send({ error: "Internal Server Error" });
      }
    });

    //Get Recommended medicines
    app.get('/recommended-medicines', async (req, res) => {
      const result = await medicineCollection.find().sort({ views: -1 }).limit(6).toArray();
      res.send(result);
    });

    // POST feedback
    app.post('/feedback', async (req, res) => {
      const feedback = req.body;
      const result = await feedbackCollection.insertOne(feedback);
      res.send(result);
    });

    // GET feedback
    app.get('/feedback', async (req, res) => {
      const feedbacks = await feedbackCollection.find().sort({ date: -1 }).limit(6).toArray();
      res.send(feedbacks);
    });

    //strip payment

    app.post('/create-payment-intent', async (req, res) => {
      const { amount } = req.body;

      try {
        const paymentIntent = await stripe.paymentIntents.create({
          amount: amount * 100, // amount in cents
          currency: 'usd',
          payment_method_types: ['card'],
        });

        res.send({ clientSecret: paymentIntent.client_secret });
      } catch (error) {
        res.status(500).send({ error: error.message });
      }
    });



    // Send a ping to confirm a successful connection
    await client.db("admin").command({ ping: 1 });
    console.log("Pinged your deployment. You successfully connected to MongoDB!");
  } finally {
    // Ensures that the client will close when you finish/error
    //await client.close();
  }
}
run().catch(console.dir);

// Test GET endpoint
app.get('/', (req, res) => {
  res.send('📦 Medicine server is running');
});

// Start server
app.listen(PORT, () => {
  console.log(`🚀 Server is listening on port ${PORT}`);
});