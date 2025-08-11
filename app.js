import {
    IAMClient,
    CreateRoleCommand,
    PutRolePolicyCommand
} from "@aws-sdk/client-iam";
import {
    CloudWatchLogsClient,
    CreateLogGroupCommand
} from "@aws-sdk/client-cloudwatch-logs";
import dotenv from "dotenv";

dotenv.config();

const REGION = process.env.UNOSECUR_AWS_REGION; // AWS region
if (!REGION) {
    throw new Error("UNOSECUR_AWS_REGION is not set in .env file");
}


const iamClient = new IAMClient({
    region: REGION,
    credentials: {
        accessKeyId: process.env.UNOSECUR_ACCOUNT_KEY,
        secretAccessKey: process.env.UNOSECUR_ACCOUNT_SECRET
    }
});


const logsClient = new CloudWatchLogsClient({
    region: REGION,
    credentials: {
        accessKeyId: process.env.UNOSECUR_ACCOUNT_KEY,
        secretAccessKey: process.env.UNOSECUR_ACCOUNT_SECRET
    }
});


async function setupCustomerHcpStream(customerName, hcpAwsId, hcpExternalId) {
    const logGroupName = `hcp_log_${customerName}`;


    // 1. Create dedicated log group
    const res = await logsClient.send(
        new CreateLogGroupCommand({ logGroupName })
    );
    console.log(`✅ Log group created: ${logGroupName}`);
    console.log(`res >>>>>>>:`, JSON.stringify(res));


    // 2. Create IAM role trust policy for HCP
    const trustPolicy = {
        Version: "2012-10-17",
        Statement: [
            {
                Effect: "Allow",
                Principal: { AWS: `arn:aws:iam::${hcpAwsId}:root` },
                Action: "sts:AssumeRole",
                Condition: { StringEquals: { "sts:ExternalId": hcpExternalId } }
            }
        ]
    };

    const roleName = `${customerName}-hcp-cloudwatch-audit-role`;
    const roleResp = await iamClient.send(
        new CreateRoleCommand({
            RoleName: roleName,
            AssumeRolePolicyDocument: JSON.stringify(trustPolicy),
            Description: `Role for HCP audit log streaming from ${customerName}`
        })
    );
    console.log(`✅ IAM role created: ${roleResp.Role.Arn}`);


    // 3. Add inline policy to write only to that log group
    const logGroupPolicy = {
        Version: "2012-10-17",
        Statement: [
            {
                Effect: "Allow",
                Action: [
                    "autoscaling:Describe*",
                    "cloudwatch:*",
                    "logs:*",
                    "sns:*",
                    "iam:GetPolicy",
                    "iam:GetPolicyVersion",
                    "iam:GetRole",
                    "oam:ListSinks",
                    "application-autoscaling:DescribeScalingPolicies",
                    "application-signals:*",
                    "autoscaling:DescribeAutoScalingGroups",
                    "autoscaling:DescribePolicies",
                    "cloudwatch:*",
                    "sns:CreateTopic",
                    "sns:ListSubscriptions",
                    "sns:ListSubscriptionsByTopic",
                    "sns:ListTopics",
                    "sns:Subscribe",
                    "iam:GetPolicy",
                    "iam:GetPolicyVersion",
                    "iam:GetRole",
                    "oam:ListSinks",
                    "rum:*",
                    "synthetics:*",
                    "xray:*"
                ],
                Resource: `*`
                // "Resource": [
                //     `arn:aws:logs:${REGION}:${process.env.UNOSECUR_ACCOUNT_ID}:log-group:${logGroupName}:*`
                // ]
            }
        ]
    };


    await iamClient.send(
        new PutRolePolicyCommand({
            RoleName: roleName,
            PolicyName: `HCPCloudWatchWrite-${customerName}`,
            PolicyDocument: JSON.stringify(logGroupPolicy)
        })
    );
    console.log(`✅ Attached log group write policy to ${roleName}`);


    return {
        customerName,
        roleArn: roleResp.Role.Arn,
        logGroupName,
        region: REGION
    };
}


// Example usage
(async () => {
    const customers = [
        {
            name: "gowthamunosecur",
            hcpAwsId: "711430482607", // from HCP
            hcpExternalId: "bc32915c9df94069a0d00e415eb9a7f4" // from HCP
        }
    ];


    for (const c of customers) {
        const result = await setupCustomerHcpStream(c.name, c.hcpAwsId, c.hcpExternalId);
        console.log(`\nSend to customer:`, {
            DestinationName: `hcp-${c.name}`,
            RoleARN: result.roleArn,
            Region: result.region
        });
    }
})();
