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
    const db = client.db('medicine-store');
    const medicineCollection = db.collection('medicines');
    const feedbackCollection = db.collection('feedback');
    const usersCollection = db.collection('users');
    const paymentsCollection = db.collection('payments');
    const advertisementsCollection = db.collection('advertisements');
    const categoryCollection = db.collection('categories');

    // ===== USERS =====
    app.post('/users', async (req, res) => {
      const user = req.body;
      if (!user?.email) return res.status(400).send({ error: "Email is required" });
      const existingUser = await usersCollection.findOne({ email: user.email });
      if (existingUser) return res.send({ success: false, message: 'User already exists' });
      user.role = 'user';
      const result = await usersCollection.insertOne(user);
      res.send({ success: true, insertedId: result.insertedId });
    });

    app.get('/users/:email', async (req, res) => {
      const user = await usersCollection.findOne({ email: req.params.email });
      res.send(user);
    });

    app.get('/users', async (req, res) => {
      try {
        const users = await usersCollection.find().toArray();
        res.send(users);
      } catch (error) {
        console.error('Failed to fetch users:', error);
        res.status(500).send({ error: 'Failed to fetch users' });
      }
    });


    app.patch('/users/role/:id', async (req, res) => {
      const result = await usersCollection.updateOne(
        { _id: new ObjectId(req.params.id) },
        { $set: { role: req.body.role } }
      );
      res.send(result);
    });

    app.get('/users/admin/:email', async (req, res) => {
      const user = await usersCollection.findOne({ email: req.params.email });
      res.send({ isAdmin: user?.role === 'admin' });
    });

    // ===== MEDICINES =====
    app.post('/medicines', async (req, res) => {
      const medicine = req.body;
      medicine.createdAt = new Date(); // ensure createdAt is saved
      const result = await medicineCollection.insertOne(medicine);
      res.send(result);
    });

    app.get('/medicines', async (req, res) => {
      const page = parseInt(req.query.page) || 1;
      const limit = parseInt(req.query.limit) || 10;
      const skip = (page - 1) * limit;
      const medicines = await medicineCollection.find().skip(skip).limit(limit).toArray();
      res.send(medicines);
    });

    app.get('/medicines/:id', async (req, res) => {
      const result = await medicineCollection.findOne({ _id: new ObjectId(req.params.id) });
      res.send(result);
    });

    app.get('/category-stats', async (req, res) => {
      const result = await medicineCollection.aggregate([
        { $group: { _id: "$category", count: { $sum: 1 }, image: { $first: "$image" } } },
        { $project: { _id: 0, category: "$_id", count: 1, image: 1 } },
        { $sort: { category: 1 } }
      ]).toArray();
      res.send(result);
    });

    app.get('/discounted-medicines', async (req, res) => {
      const discounted = await medicineCollection.find({ discount: { $gt: 0 } }).toArray();
      res.send(discounted);
    });

    app.get('/recommended-medicines', async (req, res) => {
      const result = await medicineCollection.find().sort({ views: -1 }).limit(6).toArray();
      res.send(result);
    });

    // Recently Added Medicines
    // app.get('/medicines/recent', async (req, res) => {
    //   const recent = await medicineCollection
    //     .find({ createdAt: { $exists: true } })
    //     .sort({ createdAt: -1 })
    //     .limit(8)
    //     .toArray();
    //   res.send(recent);
    // });

    app.get('/medicines/recent', async (req, res) => {
      try {
        const recent = await medicineCollection
          .find({ createdAt: { $type: "date" } }) // ensure it's a Date type
          .sort({ createdAt: -1 })
          .limit(8)
          .toArray();
        res.send(recent);
      } catch (error) {
        console.error('Error fetching recent medicines:', error);
        res.status(500).send({ error: 'Failed to fetch recent medicines' });
      }
    });


    // ===== FEEDBACK =====
    app.post('/feedback', async (req, res) => {
      const result = await feedbackCollection.insertOne(req.body);
      res.send(result);
    });

    app.get('/feedback', async (req, res) => {
      const feedbacks = await feedbackCollection.find().sort({ date: -1 }).limit(6).toArray();
      res.send(feedbacks);
    });

    // ===== PAYMENTS =====
    app.post('/create-payment-intent', async (req, res) => {
      try {
        const { amount } = req.body;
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

    app.post('/payments', async (req, res) => {
      const payment = req.body;
      payment.date = new Date();
      const result = await paymentsCollection.insertOne(payment);
      res.send(result);
    });

    app.get('/payments', async (req, res) => {
      const payments = await paymentsCollection.find().toArray();
      res.send(payments);
    });

    app.patch('/payments/approve/:id', async (req, res) => {
      const result = await paymentsCollection.updateOne(
        { _id: new ObjectId(req.params.id) },
        { $set: { status: 'paid' } }
      );
      res.send(result);
    });

    app.get('/payments/:email', async (req, res) => {
      const payments = await paymentsCollection.find({ email: req.params.email }).sort({ date: -1 }).toArray();
      res.send(payments);
    });

    app.get('/payments/seller/:email', async (req, res) => {
      const payments = await paymentsCollection.find({ 'items.sellerEmail': req.params.email }).toArray();
      res.send(payments);
    });

    app.get('/payments/seller-revenue', async (req, res) => {
      const payments = await paymentsCollection.find().toArray();
      let paidTotal = 0, pendingTotal = 0;
      payments.forEach(payment => {
        payment.items.forEach(item => {
          const total = item.price * item.quantity;
          if (item.sellerEmail === req.query.email) {
            payment.status === 'paid' ? paidTotal += total : pendingTotal += total;
          }
        });
      });
      res.send({ paidTotal, pendingTotal });
    });

    app.get('/payments/admin-revenue', async (req, res) => {
      const payments = await paymentsCollection.find().toArray();
      let paidTotal = 0, pendingTotal = 0;
      payments.forEach(payment => {
        payment.items.forEach(item => {
          const total = item.price * item.quantity;
          payment.status === 'paid' ? paidTotal += total : pendingTotal += total;
        });
      });
      res.send({ paidTotal, pendingTotal });
    });

    // ===== ADVERTISEMENTS =====
    app.get('/advertisements', async (req, res) => {
      const matchStage = req.query.sellerEmail ? { sellerEmail: req.query.sellerEmail } : {};
      const ads = await advertisementsCollection.find(matchStage).toArray();
      res.send(ads);
    });

    app.post('/advertisements', async (req, res) => {
      const ad = req.body;
      ad.status = 'pending';
      const result = await advertisementsCollection.insertOne(ad);
      res.send(result);
    });

    app.patch('/advertisements/approve/:id', async (req, res) => {
      const result = await advertisementsCollection.updateOne(
        { _id: new ObjectId(req.params.id) },
        { $set: { status: 'approved' } }
      );
      res.send(result);
    });

    app.patch('/advertisements/toggle/:id', async (req, res) => {
      const result = await advertisementsCollection.updateOne(
        { _id: new ObjectId(req.params.id) },
        { $set: { status: req.body.status } }
      );
      res.send(result);
    });

    app.get('/advertisements/home', async (req, res) => {
      const ads = await advertisementsCollection.find({ status: 'approved' }).toArray();
      res.send(ads);
    });

    // ===== CATEGORIES =====
    app.get('/categories', async (req, res) => {
      const result = await categoryCollection.find().toArray();
      res.send(result);
    });

    app.post('/categories', async (req, res) => {
      const result = await categoryCollection.insertOne(req.body);
      res.send(result);
    });

    app.patch('/categories/:id', async (req, res) => {
      const result = await categoryCollection.updateOne(
        { _id: new ObjectId(req.params.id) },
        { $set: req.body }
      );
      res.send(result);
    });

    app.delete('/categories/:id', async (req, res) => {
      const result = await categoryCollection.deleteOne({ _id: new ObjectId(req.params.id) });
      res.send(result);
    });

  } catch (err) {
    console.error("Server error:", err);
  }
}

run().catch(console.dir);

app.get('/', (req, res) => {
  res.send('Medicine server is running');
});

app.listen(PORT, () => {
  console.log(`Server is listening on port ${PORT}`);
});
