# ==========================================
# MedAid Backend - Flask API Server
# File: backend/app.py
# ==========================================

from flask import Flask, request, jsonify
from flask_cors import CORS
import torch
import json
from transformers import AutoTokenizer, AutoModelForSequenceClassification
import logging
from datetime import datetime
import os

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

# Initialize Flask app
app = Flask(__name__)
CORS(app)  # Enable CORS for all routes

# ==========================================
# MODEL LOADING
# ==========================================

class MedAidPredictor:
    """
    MedAid Disease Prediction Model
    Predicts diseases from symptom descriptions and provides home remedies.
    """
    
    def __init__(self, model_path):
        """
        Initialize the predictor
        
        Args:
            model_path (str): Path to the model directory
        """
        logger.info(f"Loading MedAid model from {model_path}...")
        
        # Set device
        self.device = torch.device('cuda' if torch.cuda.is_available() else 'cpu')
        logger.info(f"Using device: {self.device}")
        
        try:
            # Load tokenizer
            self.tokenizer = AutoTokenizer.from_pretrained(model_path)
            logger.info("✓ Tokenizer loaded")
            
            # Load model
            self.model = AutoModelForSequenceClassification.from_pretrained(model_path)
            self.model.to(self.device)
            self.model.eval()
            logger.info("✓ Model loaded")
            
            # Load label mappings
            with open(f'{model_path}/label_mapping.json', 'r', encoding='utf-8') as f:
                label_data = json.load(f)
                self.id_to_disease = {int(k): v for k, v in label_data['id_to_disease'].items()}
                self.disease_to_id = {v: int(k) for k, v in label_data['id_to_disease'].items()}
                self.max_length = label_data.get('max_length', 128)
            
            logger.info(f"✓ Loaded {len(self.id_to_disease)} disease mappings")
            
            # Load remedies
            with open(f'{model_path}/remedies.json', 'r', encoding='utf-8') as f:
                remedies_data = json.load(f)
                self.remedies_dict = {
                    item['disease_label']: item['home_remedies'] 
                    for item in remedies_data
                }
            
            logger.info(f"✓ Loaded {len(self.remedies_dict)} remedies")
            logger.info("✓ Model initialization complete!")
            
        except Exception as e:
            logger.error(f"Error loading model: {str(e)}")
            raise
    
    def predict(self, symptom_text, top_k=3):
        """
        Predict disease from symptom description
        
        Args:
            symptom_text (str): Description of symptoms
            top_k (int): Number of top predictions to return (default: 3)
            
        Returns:
            dict: Prediction results with confidence scores and remedies
        """
        try:
            if not symptom_text or not symptom_text.strip():
                raise ValueError("Symptom text cannot be empty")
            
            logger.info(f"Predicting for symptoms: {symptom_text[:50]}...")
            
            # Tokenize
            encoding = self.tokenizer(
                symptom_text,
                add_special_tokens=True,
                max_length=self.max_length,
                padding='max_length',
                truncation=True,
                return_tensors='pt'
            )
            
            # Move to device
            encoding = {k: v.to(self.device) for k, v in encoding.items()}
            
            # Get predictions
            with torch.no_grad():
                outputs = self.model(**encoding)
                probabilities = torch.nn.functional.softmax(outputs.logits, dim=-1)[0]
            
            # Get top-k predictions
            top_probs, top_indices = torch.topk(probabilities, k=min(top_k, len(self.id_to_disease)))
            
            # Format predictions
            predictions = []
            for prob, idx in zip(top_probs, top_indices):
                disease = self.id_to_disease[idx.item()]
                predictions.append({
                    'disease': disease,
                    'confidence': float(prob),
                    'confidence_percent': f"{float(prob)*100:.2f}%",
                    'remedy': self.remedies_dict.get(disease, "No remedy available")
                })
            
            result = {
                'success': True,
                'input': symptom_text,
                'predictions': predictions,
                'primary_disease': predictions[0]['disease'],
                'primary_confidence': predictions[0]['confidence'],
                'primary_remedy': predictions[0]['remedy'],
                'top_k': len(predictions),
                'timestamp': datetime.now().isoformat()
            }
            
            logger.info(f"✓ Prediction: {predictions[0]['disease']} ({predictions[0]['confidence']:.2%})")
            
            return result
            
        except Exception as e:
            logger.error(f"Prediction error: {str(e)}")
            raise
    
    def get_remedy(self, disease_name):
        """
        Get home remedy for a specific disease
        
        Args:
            disease_name (str): Name of the disease
            
        Returns:
            str: Home remedy or "Not found"
        """
        return self.remedies_dict.get(disease_name, "Remedy not found for this disease")
    
    def get_all_diseases(self):
        """Get list of all diseases the model can predict"""
        return list(self.id_to_disease.values())

# ==========================================
# GLOBAL MODEL INSTANCE
# ==========================================

# Initialize predictor (change path to your model)
MODEL_PATH = './model'  # Update this path

try:
    predictor = MedAidPredictor(MODEL_PATH)
    logger.info("=" * 60)
    logger.info("MedAid Backend Server Ready!")
    logger.info("=" * 60)
except Exception as e:
    logger.error(f"Failed to load model: {str(e)}")
    logger.error("Make sure the model files are in the correct location!")
    predictor = None

# ==========================================
# API ROUTES
# ==========================================

@app.route('/', methods=['GET'])
def root():
    """Root endpoint - API information"""
    return jsonify({
        'message': 'MedAid Disease Prediction API',
        'version': '1.0.0',
        'status': 'online',
        'endpoints': {
            'predict': '/predict (POST)',
            'remedy': '/remedy/<disease_name> (GET)',
            'diseases': '/diseases (GET)',
            'health': '/health (GET)'
        },
        'model_loaded': predictor is not None,
        'timestamp': datetime.now().isoformat()
    })

@app.route('/health', methods=['GET'])
def health_check():
    """Health check endpoint"""
    if predictor is None:
        return jsonify({
            'status': 'error',
            'message': 'Model not loaded',
            'model_loaded': False
        }), 503
    
    return jsonify({
        'status': 'healthy',
        'model_loaded': True,
        'num_diseases': len(predictor.get_all_diseases()),
        'device': str(predictor.device),
        'timestamp': datetime.now().isoformat()
    })

@app.route('/predict', methods=['POST'])
def predict_disease():
    """
    Predict disease from symptoms
    
    Request body:
    {
        "symptoms": "I have fever and cough",
        "top_k": 3  # optional, default 3
    }
    
    Response:
    {
        "success": true,
        "primary_disease": "Flu",
        "primary_confidence": 0.85,
        "primary_remedy": "Rest and drink fluids...",
        "predictions": [...]
    }
    """
    try:
        # Check if model is loaded
        if predictor is None:
            return jsonify({
                'success': False,
                'error': 'Model not loaded. Please check server logs.'
            }), 503
        
        # Get request data
        data = request.get_json()
        
        if not data:
            return jsonify({
                'success': False,
                'error': 'No JSON data provided'
            }), 400
        
        # Get symptoms from request
        symptoms = data.get('symptoms') or data.get('message') or data.get('symptom_text')
        
        if not symptoms:
            return jsonify({
                'success': False,
                'error': 'No symptoms provided. Use "symptoms" or "message" field.'
            }), 400
        
        # Validate symptoms
        if not symptoms.strip():
            return jsonify({
                'success': False,
                'error': 'Symptoms cannot be empty'
            }), 400
        
        # Get top_k parameter (optional)
        top_k = data.get('top_k', 3)
        
        # Validate top_k
        if not isinstance(top_k, int) or top_k < 1 or top_k > 10:
            top_k = 3
        
        # Make prediction
        result = predictor.predict(symptoms, top_k=top_k)
        
        # Log request
        logger.info(f"Prediction request - Symptoms: {symptoms[:50]}... | Result: {result['primary_disease']}")
        
        return jsonify(result), 200
        
    except ValueError as e:
        logger.warning(f"Validation error: {str(e)}")
        return jsonify({
            'success': False,
            'error': str(e)
        }), 400
        
    except Exception as e:
        logger.error(f"Server error: {str(e)}")
        return jsonify({
            'success': False,
            'error': 'Internal server error. Please check server logs.'
        }), 500

@app.route('/remedy/<disease_name>', methods=['GET'])
def get_remedy(disease_name):
    """
    Get home remedy for a specific disease
    
    Example: GET /remedy/Flu
    
    Response:
    {
        "success": true,
        "disease": "Flu",
        "remedy": "Rest, drink fluids..."
    }
    """
    try:
        if predictor is None:
            return jsonify({
                'success': False,
                'error': 'Model not loaded'
            }), 503
        
        remedy = predictor.get_remedy(disease_name)
        
        if remedy == "Remedy not found for this disease":
            return jsonify({
                'success': False,
                'error': f"No remedy found for '{disease_name}'",
                'available_diseases': predictor.get_all_diseases()
            }), 404
        
        return jsonify({
            'success': True,
            'disease': disease_name,
            'remedy': remedy,
            'timestamp': datetime.now().isoformat()
        }), 200
        
    except Exception as e:
        logger.error(f"Error getting remedy: {str(e)}")
        return jsonify({
            'success': False,
            'error': 'Internal server error'
        }), 500

@app.route('/diseases', methods=['GET'])
def get_diseases():
    """
    Get list of all diseases the model can predict
    
    Response:
    {
        "success": true,
        "total_diseases": 45,
        "diseases": ["Acne", "Allergies", ...]
    }
    """
    try:
        if predictor is None:
            return jsonify({
                'success': False,
                'error': 'Model not loaded'
            }), 503
        
        diseases = predictor.get_all_diseases()
        
        return jsonify({
            'success': True,
            'total_diseases': len(diseases),
            'diseases': sorted(diseases),
            'timestamp': datetime.now().isoformat()
        }), 200
        
    except Exception as e:
        logger.error(f"Error getting diseases: {str(e)}")
        return jsonify({
            'success': False,
            'error': 'Internal server error'
        }), 500

# ==========================================
# ERROR HANDLERS
# ==========================================

@app.errorhandler(404)
def not_found(error):
    """Handle 404 errors"""
    return jsonify({
        'success': False,
        'error': 'Endpoint not found',
        'available_endpoints': [
            '/predict (POST)',
            '/remedy/<disease_name> (GET)',
            '/diseases (GET)',
            '/health (GET)'
        ]
    }), 404

@app.errorhandler(500)
def internal_error(error):
    """Handle 500 errors"""
    logger.error(f"Internal server error: {str(error)}")
    return jsonify({
        'success': False,
        'error': 'Internal server error'
    }), 500

@app.errorhandler(405)
def method_not_allowed(error):
    """Handle 405 errors"""
    return jsonify({
        'success': False,
        'error': 'Method not allowed'
    }), 405

# ==========================================
# REQUEST/RESPONSE LOGGING
# ==========================================

@app.before_request
def log_request():
    """Log all incoming requests"""
    logger.info(f"Request: {request.method} {request.path} from {request.remote_addr}")

@app.after_request
def log_response(response):
    """Log all outgoing responses"""
    logger.info(f"Response: {response.status_code} for {request.method} {request.path}")
    return response

# ==========================================
# RUN SERVER
# ==========================================

if __name__ == '__main__':
    print("\n" + "=" * 60)
    print("🏥 MedAid Backend Server")
    print("=" * 60)
    print(f"Model Path: {MODEL_PATH}")
    print(f"Model Loaded: {predictor is not None}")
    if predictor:
        print(f"Diseases: {len(predictor.get_all_diseases())}")
        print(f"Device: {predictor.device}")
    print("=" * 60)
    print("\n🚀 Starting server on http://127.0.0.1:5000")
    print("📝 Press Ctrl+C to stop\n")
    
    # Run Flask app
    app.run(
        host='0.0.0.0',  # Accessible from any IP
        port=5000,
        debug=True,  # Enable debug mode for development
        threaded=True  # Enable multi-threading
    )