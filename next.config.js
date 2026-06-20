/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // LangChain / LangGraph pull in optional native deps that should not be
  // bundled into server components. Mark them external so Next leaves them alone.
  serverExternalPackages: [
    "@langchain/community",
    "@langchain/core",
    "@langchain/langgraph",
    "@pinecone-database/pinecone",
    "langsmith",
  ],
};

module.exports = nextConfig;
