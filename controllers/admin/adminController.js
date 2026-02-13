import User from '../../models/userschema.js';

export const showLoginPage = (req,res) => {
  try{
    console.log('welcome admin')
    res.render('admin/login');
  }catch(error){
    res.render('user/error/pageNotFound');
  }
}

export const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.render('user/Auth/login', {
        message: 'Email and password are required'
      });
    }

    
    if (
      email === process.env.ADMIN_EMAIL &&
      password === process.env.ADMIN_PASSWORD
    ) {
      req.session.isAdmin = true;
      req.session.isUser = false;

      return res.redirect('/admin/customers');
    }

    
    const user = await User.findOne({ email });

    if (!user) {
      return res.render('user/Auth/login', {
        message: 'Invalid credentials'
      });
    }

    const isMatch = await bcrypt.compare(password, user.password);

    if (!isMatch) {
      return res.render('user/Auth/login', {
        message: 'Invalid credentials'
      });
    }

    req.session.user = user._id;
    req.session.isUser = true;
    req.session.isAdmin = false;

    return res.redirect('/');

  } catch (error) {
    console.error(error);
    res.status(500).render('user/error/pageNotFound');
  }
};


export const showCustomers = async (req, res) => {
  try {
    const customers = await User.find({ role: 'user' })
      .sort({ createdAt: -1 })
      .lean();


    const formattedCustomers = customers.map(user => ({
      _id: user._id,
      name: user.fullname || user.username,
      email: user.email,
      isBlocked: user.isBlocked,
      orderCount: 0,      
      totalSpent: 0,      
      createdAt: user.createdAt
    }));

    res.render('admin/customers', {
      customers: formattedCustomers
    });
  } catch (error) {
    console.error('Error loading customers:', error);
    res.status(500).send('Server Error');
  }
};


export const toggleBlockCustomer = async (req, res) => {
  try {
    const { id } = req.params;

    const user = await User.findById(id);
    if (!user) {
      return res.status(404).json({ success: false });
    }

    

   if(user.isBlocked) {
    user.isBlocked = false;
   }else{
    user.isBlocked = true;
    req.session.user = null;
   }
    await user.save();


    res.json({
      success: true,
      //isBlocked: user.isBlocked
    });
  } catch (error) {
    console.error('Toggle block error:', error);
    res.status(500).json({ success: false });
  }
};


export const deleteCustomer = async (req, res) => {
  try {
    const { id } = req.params;

    await User.findByIdAndDelete(id);

    res.status(200).json({ success: true });
  } catch (error) {
    console.error('Delete customer error:', error);
    res.status(500).json({ success: false });
  }
};

export const showEditCustomer = async (req,res) => {
  try{
    const {id} = req.params;

    const customer  = await User.findById(id).lean();

    if(!customer){
      return res.redirect('/admin/customers');
    }

    res.render('admin/edit-customers',{
      customer
    });
  }catch(error){
    console.error('Edit customer page error: ',error);
    res.redirect('/admin/customers');
  }
};

export const updateCustomer = async (req,res) => {
  try{
    const {id} = req.params;
    const {fullname , email} = req.body;

    await User.findByIdAndUpdate(id,{
      fullname,
      email
    });

    res.redirect('/admin/customers');
  }catch(error){
    console.error(error);
    res.redirect('/admin/customers');
  }
}


export const logout = (req, res) => {
  req.session.destroy(() => {
    res.redirect('/admin/login');
  });
};
