import {
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	NodeConnectionType,
	NodeOperationError,
} from 'n8n-workflow';

const { AparaviDTC: AparaviDTCClient } = require('aparavi-dtc-node-sdk');

export class AparaviUnified implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Aparavi DTC',
		name: 'aparaviUnified',
		icon: 'file:aparavi.svg',
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"]}}',
		description: 'Complete Aparavi DTC platform with OCR, parsing, transcription, PII censoring, and custom pipelines',
		defaults: {
			name: 'Aparavi DTC',
		},
		inputs: [NodeConnectionType.Main],
		outputs: [NodeConnectionType.Main],
		credentials: [
			{
				name: 'aparaviApi',
				required: true,
			},
		],
		properties: [
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'Custom Pipeline',
						value: 'customPipeline',
						description: 'Execute a custom workflow pipeline',
					},
					{
						name: 'Simple OCR',
						value: 'simpleOCR',
						description: 'Extract text from images using OCR',
					},
					{
						name: 'Simple Parse',
						value: 'simpleParse',
						description: 'Parse documents and extract structured data',
					},
					{
						name: 'Audio Transcribe',
						value: 'audioTranscribe',
						description: 'Convert audio to text',
					},
					{
						name: 'Audio Summary',
						value: 'audioSummary',
						description: 'Generate summary from audio',
					},
					{
						name: 'Anonymize PII',
						value: 'anonymizePII',
						description: 'Detect and anonymize PII in text',
					},
					{
						name: 'Advanced Parser',
						value: 'advancedParser',
						description: 'Advanced document parsing with multiple outputs',
					},
					{
						name: 'PII Censor - USA',
						value: 'piiCensorUSA',
						description: 'Censor USA-specific PII (SSN, driver license, etc.)',
					},
					{
						name: 'PII Censor - International',
						value: 'piiCensorInternational',
						description: 'Censor international PII (passport, phone, etc.)',
					},
					{
						name: 'PII Censor - Healthcare (HIPAA)',
						value: 'piiCensorHIPAA',
						description: 'Censor healthcare data under HIPAA regulations',
					},
				],
				default: 'simpleOCR',
			},
			{
				displayName: 'Input Type',
				name: 'inputType',
				type: 'options',
				options: [
					{
						name: 'File Path',
						value: 'file',
						description: 'Process a file from the local filesystem',
					},
					{
						name: 'Binary Data',
						value: 'binary',
						description: 'Process binary data from previous node',
					},
					{
						name: 'Text Data',
						value: 'text',
						description: 'Process text data from previous node',
					},
				],
				default: 'file',
				displayOptions: {
					show: {
						operation: ['simpleOCR', 'simpleParse', 'audioTranscribe', 'audioSummary', 'advancedParser', 'piiCensorUSA', 'piiCensorInternational', 'piiCensorHIPAA'],
					},
				},
			},
			{
				displayName: 'File Path',
				name: 'filePath',
				type: 'string',
				default: '',
				placeholder: '/path/to/your/file.pdf',
				description: 'Full path to the file to process',
				displayOptions: {
					show: {
						inputType: ['file'],
					},
				},
			},
			{
				displayName: 'Binary Property',
				name: 'binaryPropertyName',
				type: 'string',
				default: 'data',
				description: 'Name of the binary property containing the file to process',
				displayOptions: {
					show: {
						inputType: ['binary'],
					},
				},
			},
			{
				displayName: 'Text Data',
				name: 'textData',
				type: 'string',
				default: '',
				description: 'Text data to process',
				displayOptions: {
					show: {
						inputType: ['text'],
					},
				},
			},
			{
				displayName: 'Input Data Mode',
				name: 'inputData',
				type: 'options',
				options: [
					{
						name: 'All Fields',
						value: 'all',
						description: 'Process all fields in the input data',
					},
					{
						name: 'Specific Fields',
						value: 'specific',
						description: 'Process only specified fields',
					},
				],
				default: 'all',
				displayOptions: {
					show: {
						operation: ['piiCensorUSA', 'piiCensorInternational', 'piiCensorHIPAA'],
					},
				},
			},
			{
				displayName: 'Fields to Process',
				name: 'fieldsToProcess',
				type: 'string',
				default: '',
				placeholder: 'name,email,phone',
				description: 'Comma-separated list of field names to process',
				displayOptions: {
					show: {
						operation: ['piiCensorUSA', 'piiCensorInternational', 'piiCensorHIPAA'],
						inputData: ['specific'],
					},
				},
			},
			{
				displayName: 'Censor Character',
				name: 'censorChar',
				type: 'string',
				default: '█',
				description: 'Character to use for censoring PII',
				displayOptions: {
					show: {
						operation: ['piiCensorUSA', 'piiCensorInternational', 'piiCensorHIPAA'],
					},
				},
			},
			{
				displayName: 'Pipeline JSON',
				name: 'pipelineJson',
				type: 'json',
				default: '',
				description: 'Custom pipeline configuration in JSON format',
				displayOptions: {
					show: {
						operation: ['customPipeline'],
					},
				},
			},
			{
				displayName: 'Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				options: [
					{
						displayName: 'Custom Base URL',
						name: 'customBaseUrl',
						type: 'string',
						default: '',
						placeholder: 'https://eaas-dev.aparavi.com',
						description: 'Override the default API base URL (leave empty for default)',
					},
					{
						displayName: 'Timeout (seconds)',
						name: 'timeout',
						type: 'number',
						default: 300,
						description: 'Timeout for the operation in seconds',
					},
					{
						displayName: 'Retry Attempts',
						name: 'retryAttempts',
						type: 'number',
						default: 3,
						description: 'Number of retry attempts on failure',
					},
				],
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		// Get credentials
		const credentials = await this.getCredentials('aparaviApi');
		if (!credentials?.apiKey) {
			throw new NodeOperationError(this.getNode(), 'Aparavi API credentials are required');
		}

		// Get custom base URL from first item (assuming all items use same config)
		const customBaseUrl = this.getNodeParameter('options.customBaseUrl', 0) as string;
		
		// Initialize Aparavi DTC client with custom base URL if provided
		const client = new AparaviDTCClient(credentials.apiKey as string, customBaseUrl);
		
		// Log custom base URL usage
		if (customBaseUrl && customBaseUrl.trim() !== '') {
			console.log('🌐 Using custom base URL:', customBaseUrl);
		} else {
			console.log('🌐 Using default base URL: https://eaas-dev.aparavi.com');
		}

		// Get parameters from first item (assuming all items use same config)
		const piiType = this.getNodeParameter('operation', 0) as string;
		const inputDataMode = this.getNodeParameter('inputData', 0) as string;
		const fieldsToProcess = inputDataMode === 'specific' ? this.getNodeParameter('fieldsToProcess', 0) as string : '';
		const censorChar = this.getNodeParameter('censorChar', 0, '█') as string;
		const options = this.getNodeParameter('options', 0) as any;

		// Create pipeline configuration based on PII type
		const classificationMap: { [key: string]: { name: string; description: string } } = {
			usa: {
				name: 'United States Personal Data Policy',
				description: 'Detects personal data applicable to United States Federal and State laws',
			},
			international: {
				name: 'International Personal Data Policy',
				description: 'Detects personal data applicable to international regulations (GDPR, etc.)',
			},
			hipaa: {
				name: 'HIPAA Healthcare Data Policy',
				description: 'Detects healthcare data under HIPAA regulations',
			},
		};

		const classification = classificationMap[piiType] || classificationMap.usa;

		const pipelineConfig = {
			pipeline: {
				project_id: 'default',
				nodes: [
					{
						id: 'webhook_1',
						provider: 'webhook',
						config: {
							type: 'webhook',
							mode: 'Source',
							hideForm: true,
						},
					},
					{
						id: 'pii_1',
						provider: 'pii',
						input: [['webhook_1']],
						config: {
							profile: 'default',
							multilingual: {
								enabled: false,
							},
							default: {
								classification: classification.name,
								description: classification.description,
								lanes: [],
							},
						},
					},
					{
						id: 'response_1',
						provider: 'response',
						input: [['pii_1']],
						config: {
							lanes: [],
						},
					},
				],
			},
		};

		for (let i = 0; i < items.length; i++) {
			try {
				const operation = this.getNodeParameter('operation', i) as string;
				const inputType = this.getNodeParameter('inputType', i) as string;
				const options = this.getNodeParameter('options', i) as any;

				let result: any;

				switch (operation) {
					case 'customPipeline': {
						const pipelineJson = this.getNodeParameter('pipelineJson', i) as string;
						if (!pipelineJson) {
							throw new NodeOperationError(this.getNode(), 'Pipeline JSON is required for custom pipeline operation');
						}

						let pipeline;
						try {
							pipeline = JSON.parse(pipelineJson);
						} catch (error) {
							throw new NodeOperationError(this.getNode(), 'Invalid pipeline JSON format');
						}

						console.log('🔧 Custom Pipeline - Processing...');
						result = await client.executePipeline(pipeline);
						console.log('✅ Custom Pipeline - Result:', JSON.stringify(result, null, 2));
						break;
					}

					case 'simpleOCR': {
						let filePath: string;
						if (inputType === 'file') {
							filePath = this.getNodeParameter('filePath', i) as string;
						} else if (inputType === 'binary') {
							const binaryPropertyName = this.getNodeParameter('binaryPropertyName', i) as string;
							const binaryData = this.helpers.getBinaryDataBuffer(i, binaryPropertyName);
							// Save binary data to temporary file
							const fs = require('fs');
							const path = require('path');
							const os = require('os');
							const tempDir = os.tmpdir();
							const tempFile = path.join(tempDir, `temp_${Date.now()}.pdf`);
							fs.writeFileSync(tempFile, binaryData);
							filePath = tempFile;
						} else {
							throw new NodeOperationError(this.getNode(), 'Text input not supported for OCR operation');
						}

						console.log('🔍 Simple OCR - Processing file:', filePath);
						result = await client.simpleOCR(filePath);
						console.log('✅ Simple OCR - Result:', JSON.stringify(result, null, 2));
						break;
					}

					case 'simpleParse': {
						let filePath: string;
						if (inputType === 'file') {
							filePath = this.getNodeParameter('filePath', i) as string;
						} else if (inputType === 'binary') {
							const binaryPropertyName = this.getNodeParameter('binaryPropertyName', i) as string;
							const binaryData = this.helpers.getBinaryDataBuffer(i, binaryPropertyName);
							// Save binary data to temporary file
							const fs = require('fs');
							const path = require('path');
							const os = require('os');
							const tempDir = os.tmpdir();
							const tempFile = path.join(tempDir, `temp_${Date.now()}.pdf`);
							fs.writeFileSync(tempFile, binaryData);
							filePath = tempFile;
						} else {
							throw new NodeOperationError(this.getNode(), 'Text input not supported for Parse operation');
						}

						console.log('📄 Simple Parse - Processing file:', filePath);
						result = await client.simpleParse(filePath);
						console.log('✅ Simple Parse - Result:', JSON.stringify(result, null, 2));
						break;
					}

					case 'audioTranscribe': {
						let filePath: string;
						if (inputType === 'file') {
							filePath = this.getNodeParameter('filePath', i) as string;
						} else if (inputType === 'binary') {
							const binaryPropertyName = this.getNodeParameter('binaryPropertyName', i) as string;
							const binaryData = this.helpers.getBinaryDataBuffer(i, binaryPropertyName);
							// Save binary data to temporary file
							const fs = require('fs');
							const path = require('path');
							const os = require('os');
							const tempDir = os.tmpdir();
							const tempFile = path.join(tempDir, `temp_${Date.now()}.wav`);
							fs.writeFileSync(tempFile, binaryData);
							filePath = tempFile;
						} else {
							throw new NodeOperationError(this.getNode(), 'Text input not supported for Audio Transcribe operation');
						}

						console.log('🎵 Audio Transcribe - Processing file:', filePath);
						result = await client.audioTranscribe(filePath);
						console.log('✅ Audio Transcribe - Result:', JSON.stringify(result, null, 2));
						break;
					}

					case 'audioSummary': {
						let filePath: string;
						if (inputType === 'file') {
							filePath = this.getNodeParameter('filePath', i) as string;
						} else if (inputType === 'binary') {
							const binaryPropertyName = this.getNodeParameter('binaryPropertyName', i) as string;
							const binaryData = this.helpers.getBinaryDataBuffer(i, binaryPropertyName);
							// Save binary data to temporary file
							const fs = require('fs');
							const path = require('path');
							const os = require('os');
							const tempDir = os.tmpdir();
							const tempFile = path.join(tempDir, `temp_${Date.now()}.wav`);
							fs.writeFileSync(tempFile, binaryData);
							filePath = tempFile;
						} else {
							throw new NodeOperationError(this.getNode(), 'Text input not supported for Audio Summary operation');
						}

						console.log('📝 Audio Summary - Processing file:', filePath);
						result = await client.audioSummary(filePath);
						console.log('✅ Audio Summary - Result:', JSON.stringify(result, null, 2));
						break;
					}

					case 'anonymizePII': {
						let textData: string;
						if (inputType === 'text') {
							textData = this.getNodeParameter('textData', i) as string;
						} else {
							throw new NodeOperationError(this.getNode(), 'Text input required for Anonymize PII operation');
						}

						console.log('🔒 Anonymize PII - Processing text data');
						result = await client.anonymizePII(textData);
						console.log('✅ Anonymize PII - Result:', JSON.stringify(result, null, 2));
						break;
					}

					case 'advancedParser': {
						let filePath: string;
						if (inputType === 'file') {
							filePath = this.getNodeParameter('filePath', i) as string;
						} else if (inputType === 'binary') {
							const binaryPropertyName = this.getNodeParameter('binaryPropertyName', i) as string;
							const binaryData = this.helpers.getBinaryDataBuffer(i, binaryPropertyName);
							// Save binary data to temporary file
							const fs = require('fs');
							const path = require('path');
							const os = require('os');
							const tempDir = os.tmpdir();
							const tempFile = path.join(tempDir, `temp_${Date.now()}.pdf`);
							fs.writeFileSync(tempFile, binaryData);
							filePath = tempFile;
						} else {
							throw new NodeOperationError(this.getNode(), 'Text input not supported for Advanced Parser operation');
						}

						console.log('🔧 Advanced Parser - Processing file:', filePath);
						result = await client.advancedParser(filePath);
						console.log('✅ Advanced Parser - Result:', JSON.stringify(result, null, 2));
						break;
					}

					case 'piiCensorUSA':
					case 'piiCensorInternational':
					case 'piiCensorHIPAA': {
						let inputData = items[i].json;

						// Handle specific fields processing
						if (inputDataMode === 'specific' && fieldsToProcess) {
							const fields = fieldsToProcess.split(',').map(f => f.trim());
							const filteredData: any = {};

							for (const field of fields) {
								if (inputData[field] !== undefined) {
									filteredData[field] = inputData[field];
								}
							}

							inputData = filteredData;
						}

						// Determine PII type based on operation
						let piiTypeForCensor = 'usa';
						if (operation === 'piiCensorInternational') {
							piiTypeForCensor = 'international';
						} else if (operation === 'piiCensorHIPAA') {
							piiTypeForCensor = 'hipaa';
						}

						// Update pipeline config for the specific PII type
						const classificationForCensor = classificationMap[piiTypeForCensor] || classificationMap.usa;
						if (pipelineConfig.pipeline.nodes[1]?.config?.default) {
							pipelineConfig.pipeline.nodes[1].config.default.classification = classificationForCensor.name;
							pipelineConfig.pipeline.nodes[1].config.default.description = classificationForCensor.description;
						}

						console.log(`🔒 PII Censor (${piiTypeForCensor.toUpperCase()}) - Processing data`);
						result = await client.executePipeline(pipelineConfig);
						console.log('✅ PII Censor - Result:', JSON.stringify(result, null, 2));
						break;
					}

					default:
						throw new NodeOperationError(this.getNode(), `Unknown operation: ${operation}`);
				}

				returnData.push({
					json: result,
					pairedItem: { item: i },
				});

			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({
						json: { error: (error as Error).message },
						pairedItem: { item: i },
					});
					continue;
				}
				throw error;
			}
		}

		return [returnData];
	}
}
