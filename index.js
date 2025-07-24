require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { MongoClient, ServerApiVersion, ObjectId } = require('mongodb');
const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

const uri = `mongodb+srv://${process.env.MEDICINE_USER}:${process.env.MEDICINE_PASSWORD}@cluster0.pcc1stx.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;

const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  }
});

async function run() {
  try {
    await client.connect();
    const db = client.db('medicine-store');

    const medicineCollection = db.collection('medicines');
    const feedbackCollection = db.collection('feedback');
    const usersCollection = db.collection('users');
    const paymentsCollection = db.collection('payments'); // ✅ NEW

    // ===============================
    // USERS API
    // ===============================

    app.post('/users', async (req, res) => {
      const user = req.body;
      if (!user?.email) return res.status(400).send({ error: "Email is required" });

      const existingUser = await usersCollection.findOne({ email: user.email });
      if (existingUser) {
        return res.send({ success: false, message: 'User already exists' });
      }

      user.role = 'user'; // Default role
      const result = await usersCollection.insertOne(user);
      res.send({ success: true, insertedId: result.insertedId });
    });

    app.get('/users/:email', async (req, res) => {
      const email = req.params.email;
      const user = await usersCollection.findOne({ email });
      res.send(user);
    });

    // ✅ Update user role (admin/seller/user)
    app.patch('/users/role/:id', async (req, res) => {
      const { id } = req.params;
      const { role } = req.body;
      const result = await usersCollection.updateOne(
        { _id: new ObjectId(id) },
        { $set: { role } }
      );
      res.send(result);
    });

    // ===============================
    // MEDICINE API
    // ===============================

    app.post('/medicines', async (req, res) => {
      const medicine = req.body;
      const result = await medicineCollection.insertOne(medicine);
      res.send(result);
    });

    app.get('/medicines', async (req, res) => {
      const medicines = await medicineCollection.find().toArray();
      res.send(medicines);
    });

    app.get('/medicines/:id', async (req, res) => {
      const id = req.params.id;
      const result = await medicineCollection.findOne({ _id: new ObjectId(id) });
      res.send(result);
    });

    app.get('/category-stats', async (req, res) => {
      try {
        const result = await medicineCollection.aggregate([
          {
            $group: {
              _id: "$category",
              count: { $sum: 1 },
              image: { $first: "$image" }
            }
          },
          {
            $project: {
              _id: 0,
              category: "$_id",
              count: 1,
              image: 1
            }
          },
          {
            $sort: { category: 1 }
          }
        ]).toArray();
        res.send(result);
      } catch (error) {
        console.error("Aggregation error:", error);
        res.status(500).send({ error: "Internal Server Error" });
      }
    });

    app.get('/discounted-medicines', async (req, res) => {
      try {
        const discounted = await medicineCollection.find({ discount: { $gt: 0 } }).toArray();
        res.send(discounted);
      } catch (error) {
        console.error("Error fetching discounted medicines:", error);
        res.status(500).send({ error: "Internal Server Error" });
      }
    });

    app.get('/recommended-medicines', async (req, res) => {
      const result = await medicineCollection.find().sort({ views: -1 }).limit(6).toArray();
      res.send(result);
    });

    // ===============================
    // FEEDBACK
    // ===============================

    app.post('/feedback', async (req, res) => {
      const feedback = req.body;
      const result = await feedbackCollection.insertOne(feedback);
      res.send(result);
    });

    app.get('/feedback', async (req, res) => {
      const feedbacks = await feedbackCollection.find().sort({ date: -1 }).limit(6).toArray();
      res.send(feedbacks);
    });

    // ===============================
    // PAYMENTS
    // ===============================

    app.post('/create-payment-intent', async (req, res) => {
      const { amount } = req.body;
      try {
        const paymentIntent = await stripe.paymentIntents.create({
          amount: amount * 100,
          currency: 'usd',
          payment_method_types: ['card'],
        });
        res.send({ clientSecret: paymentIntent.client_secret });
      } catch (error) {
        res.status(500).send({ error: error.message });
      }
    });

    // ✅ Save payment info
    app.post('/payments', async (req, res) => {
      const payment = req.body;
      const result = await paymentsCollection.insertOne(payment);
      res.send(result);
    });

    // ✅ Get payment history for a user
    app.get('/payments/:email', async (req, res) => {
      const email = req.params.email;
      const payments = await paymentsCollection.find({ email }).sort({ date: -1 }).toArray();
      res.send(payments);
    });

    // ===============================
    // CONNECT DB
    // ===============================

    await client.db("admin").command({ ping: 1 });
    console.log("Connected to MongoDB successfully!");

  } finally {
    // Don't close connection during app run
  }
}
run().catch(console.dir);

app.get('/', (req, res) => {
  res.send('Medicine server is running');
});

app.listen(PORT, () => {
  console.log(`Server is listening on port ${PORT}`);
});
